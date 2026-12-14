//! Noticing when the user selects text in another app, so the small Explain / Ask tile can
//! appear under it. This only reads: the mouse button state and, through the accessibility
//! API, the text the focused app reports as selected. It never sends keys (no Ctrl+C) and never
//! touches the clipboard.

/// How far the mouse must move while held for it to count as a drag-select, in physical px.
const DRAG_MIN: f64 = 8.0;
/// Two clicks closer than this (ms and px) are a double-click, which selects a word.
const DOUBLE_CLICK_MS: u64 = 450;
const DOUBLE_CLICK_PX: f64 = 6.0;

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Gesture {
    /// The left button went down here: a chance to hide the tile.
    Press(f64, f64),
    /// The button came up after a drag or a double-click: text may now be selected.
    MaybeSelected(f64, f64),
}

/// Turns raw button samples into press / maybe-selected gestures.
#[derive(Default)]
pub struct Detector {
    down_at: Option<(f64, f64)>,
    travelled: f64,
    last: (f64, f64),
    last_click: Option<(u64, f64, f64)>,
}

impl Detector {
    pub fn feed(&mut self, down: bool, x: f64, y: f64, now_ms: u64) -> Option<Gesture> {
        let gesture = match (self.down_at, down) {
            (None, true) => {
                self.down_at = Some((x, y));
                self.travelled = 0.0;
                Some(Gesture::Press(x, y))
            }
            (Some(_), true) => {
                self.travelled += ((x - self.last.0).powi(2) + (y - self.last.1).powi(2)).sqrt();
                None
            }
            (Some((sx, sy)), false) => {
                self.down_at = None;
                let moved = ((x - sx).powi(2) + (y - sy).powi(2)).sqrt();
                if moved >= DRAG_MIN || self.travelled >= DRAG_MIN * 2.0 {
                    self.last_click = None;
                    Some(Gesture::MaybeSelected(x, y))
                } else {
                    let double = matches!(self.last_click, Some((t, cx, cy))
                        if now_ms.saturating_sub(t) <= DOUBLE_CLICK_MS
                            && ((x - cx).powi(2) + (y - cy).powi(2)).sqrt() <= DOUBLE_CLICK_PX);
                    self.last_click = if double { None } else { Some((now_ms, x, y)) };
                    double.then_some(Gesture::MaybeSelected(x, y))
                }
            }
            (None, false) => None,
        };
        self.last = (x, y);
        gesture
    }
}

/// Clean up what the app reported: trim, collapse blank runs, and cap the length.
pub fn tidy(text: &str, max_chars: usize) -> Option<String> {
    let collapsed = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if collapsed.chars().count() < 2 {
        return None;
    }
    Some(collapsed.chars().take(max_chars).collect())
}

#[cfg(windows)]
pub mod platform {
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED};
    use windows::Win32::UI::Accessibility::{
        CUIAutomation, IUIAutomation, IUIAutomationTextPattern, UIA_TextPatternId,
    };
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

    /// Is the left mouse button down right now? (Reads state only.)
    pub fn left_button_down() -> bool {
        unsafe { (GetAsyncKeyState(VK_LBUTTON.0 as i32) as u16 & 0x8000) != 0 }
    }

    /// True when the window in front belongs to this app (then we ignore selections).
    pub fn foreground_is_ours() -> bool {
        unsafe {
            let hwnd = GetForegroundWindow();
            let mut pid = 0u32;
            GetWindowThreadProcessId(hwnd, Some(&mut pid));
            pid == std::process::id()
        }
    }

    /// One accessibility client per thread.
    pub struct Reader {
        automation: IUIAutomation,
    }

    impl Reader {
        pub fn new() -> Option<Self> {
            unsafe {
                let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
                let automation: IUIAutomation = CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).ok()?;
                Some(Self { automation })
            }
        }

        /// The text selected in the focused control, if the app exposes it.
        pub fn selected_text(&self) -> Option<String> {
            unsafe {
                let element = self.automation.GetFocusedElement().ok()?;
                let pattern: IUIAutomationTextPattern = element.GetCurrentPatternAs(UIA_TextPatternId).ok()?;
                let ranges = pattern.GetSelection().ok()?;
                let mut text = String::new();
                for i in 0..ranges.Length().ok()? {
                    let range = ranges.GetElement(i).ok()?;
                    let part = range.GetText(4000).ok()?.to_string();
                    if !text.is_empty() {
                        text.push(' ');
                    }
                    text.push_str(&part);
                }
                Some(text)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(samples: &[(bool, f64, f64, u64)]) -> Vec<Gesture> {
        let mut d = Detector::default();
        samples.iter().filter_map(|&(down, x, y, t)| d.feed(down, x, y, t)).collect()
    }

    #[test]
    fn a_drag_is_a_possible_selection() {
        let g = run(&[(false, 0.0, 0.0, 0), (true, 10.0, 10.0, 40), (true, 60.0, 12.0, 80), (false, 120.0, 12.0, 120)]);
        assert_eq!(g, vec![Gesture::Press(10.0, 10.0), Gesture::MaybeSelected(120.0, 12.0)]);
    }

    #[test]
    fn a_plain_click_is_not() {
        let g = run(&[(true, 10.0, 10.0, 0), (false, 11.0, 10.0, 60)]);
        assert_eq!(g, vec![Gesture::Press(10.0, 10.0)]);
    }

    #[test]
    fn a_double_click_selects_a_word() {
        let g = run(&[(true, 50.0, 50.0, 0), (false, 50.0, 50.0, 60), (true, 51.0, 50.0, 200), (false, 51.0, 50.0, 260)]);
        assert_eq!(g.last(), Some(&Gesture::MaybeSelected(51.0, 50.0)));
    }

    #[test]
    fn two_slow_clicks_are_not_a_double_click() {
        let g = run(&[(true, 50.0, 50.0, 0), (false, 50.0, 50.0, 60), (true, 50.0, 50.0, 900), (false, 50.0, 50.0, 960)]);
        assert!(!g.iter().any(|g| matches!(g, Gesture::MaybeSelected(..))));
    }

    #[test]
    fn tidy_cleans_and_caps() {
        assert_eq!(tidy("  hello\n\n  world  ", 100).as_deref(), Some("hello world"));
        assert_eq!(tidy("abcdef", 3).as_deref(), Some("abc"));
        assert_eq!(tidy(" x ", 100), None);
        assert_eq!(tidy("", 100), None);
    }
}
