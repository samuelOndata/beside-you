//! Where the notch sits. It can be dragged to one of five spots and snaps to the nearest.
//! All numbers are physical pixels on one monitor.

/// Gap between the notch window and the screen edge, in logical pixels. The window adds
/// 10 px of transparent room for the shadow, so the box sits about 14 px from the edge.
pub const EDGE_MARGIN: f64 = 4.0;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

/// Top-left corner for a notch of size (w, h) at `corner` on `monitor`. Bottom spots anchor
/// the bottom edge, so the box grows upwards when it expands.
pub fn place(corner: &str, monitor: Rect, w: i32, h: i32, scale: f64) -> (i32, i32) {
    let m = (EDGE_MARGIN * scale).round() as i32;
    let left = monitor.x + m;
    let centre = monitor.x + (monitor.w - w) / 2;
    let right = monitor.x + monitor.w - w - m;
    let top = monitor.y + m;
    let bottom = monitor.y + monitor.h - h - m;
    let middle = monitor.y + (monitor.h - h) / 2;
    match corner {
        "middle-left" => (left, middle),
        "middle-right" => (right, middle),
        "top-left" => (left, top),
        "top-right" => (right, top),
        "bottom-left" => (left, bottom),
        "bottom-right" => (right, bottom),
        _ => (centre, top),
    }
}

/// The spot whose placement is closest to where the user dropped the notch.
pub fn nearest_corner(dropped: Rect, monitor: Rect, scale: f64) -> &'static str {
    let centre = |x: i32, y: i32| ((x + dropped.w / 2) as f64, (y + dropped.h / 2) as f64);
    let (cx, cy) = centre(dropped.x, dropped.y);
    crate::settings::CORNERS
        .iter()
        .copied()
        .min_by(|a, b| {
            let dist = |corner: &str| {
                let (x, y) = place(corner, monitor, dropped.w, dropped.h, scale);
                let (sx, sy) = centre(x, y);
                (sx - cx).powi(2) + (sy - cy).powi(2)
            };
            dist(a).total_cmp(&dist(b))
        })
        .unwrap_or(crate::settings::DEFAULT_CORNER)
}

/// How close to the screen edge, in logical pixels, the mouse must be let go to tuck the bar away.
const EDGE_REACH: f64 = 3.0;

/// The bar was dragged off the screen: which edge it left by, and how far along that edge
/// (0 to 1000). That is when the mouse reached the edge, or at least half the bar is outside.
/// An edge shared with another monitor does not count: the bar is just moving across.
pub fn tuck_edge(
    mouse: (f64, f64),
    bar: Rect,
    monitor: Rect,
    others: &[Rect],
    scale: f64,
) -> Option<(&'static str, u32)> {
    let reach = EDGE_REACH * scale;
    let (left, top) = (monitor.x as f64, monitor.y as f64);
    let (right, bottom) = (left + monitor.w as f64, top + monitor.h as f64);
    let mx = mouse.0.clamp(left, right - 1.0);
    let my = mouse.1.clamp(top, bottom - 1.0);
    let (half_w, half_h) = (bar.w as f64 / 2.0, bar.h as f64 / 2.0);
    let (cx, cy) = (bar.x as f64 + half_w, bar.y as f64 + half_h);
    let along_x = ((mx - left) / monitor.w as f64 * 1000.0).round() as u32;
    let along_y = ((my - top) / monitor.h as f64 * 1000.0).round() as u32;
    let candidates = [
        ("left", mouse.0 - left <= reach || cx <= left, along_y, (left - 2.0, my)),
        ("right", right - 1.0 - mouse.0 <= reach || cx >= right, along_y, (right + 2.0, my)),
        ("top", mouse.1 - top <= reach || cy <= top, along_x, (mx, top - 2.0)),
        ("bottom", bottom - 1.0 - mouse.1 <= reach || cy >= bottom, along_x, (mx, bottom + 2.0)),
    ];
    let on_another = |(x, y): (f64, f64)| {
        others.iter().any(|o| {
            x >= o.x as f64 && y >= o.y as f64 && x < (o.x + o.w) as f64 && y < (o.y + o.h) as f64
        })
    };
    candidates
        .into_iter()
        .find(|(_, out, _, beyond)| *out && !on_another(*beyond))
        .map(|(edge, _, along, _)| (edge, along))
}

/// The spot closest to where Halo peeks in, so the bar comes back right there.
pub fn corner_near(edge: &str, along: u32) -> &'static str {
    let third = (along.min(999) * 3 / 1000) as usize;
    match edge {
        "left" => ["top-left", "middle-left", "bottom-left"][third],
        "right" => ["top-right", "middle-right", "bottom-right"][third],
        "bottom" => if along < 500 { "bottom-left" } else { "bottom-right" },
        _ => ["top-left", "top-center", "top-right"][third],
    }
}

/// Top-left corner for the tucked-away helper of size (w, h), flush with `edge` of `area`
/// (the screen without its taskbar), centred `along` (0 to 1000) that edge.
pub fn place_tucked(edge: &str, along: u32, area: Rect, w: i32, h: i32) -> (i32, i32) {
    let slide = |start: i32, length: i32, size: i32| {
        let middle = start + (length as f64 * along.min(1000) as f64 / 1000.0) as i32;
        (middle - size / 2).clamp(start, (start + length - size).max(start))
    };
    match edge {
        "left" => (area.x, slide(area.y, area.h, h)),
        "right" => (area.x + area.w - w, slide(area.y, area.h, h)),
        "bottom" => (slide(area.x, area.w, w), area.y + area.h - h),
        _ => (slide(area.x, area.w, w), area.y),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Rect = Rect { x: 0, y: 0, w: 1920, h: 1080 };

    #[test]
    fn top_center_is_centred_with_a_margin() {
        assert_eq!(place("top-center", SCREEN, 400, 40, 1.0), (760, 4));
    }

    #[test]
    fn bottom_spots_anchor_the_bottom_edge() {
        assert_eq!(place("bottom-right", SCREEN, 400, 200, 1.0), (1920 - 400 - 4, 1080 - 200 - 4));
    }

    #[test]
    fn margin_scales_with_dpi_and_respects_monitor_origin() {
        let second = Rect { x: 1920, y: 0, w: 2560, h: 1440 };
        assert_eq!(place("top-left", second, 400, 40, 1.5), (1920 + 6, 6));
    }

    #[test]
    fn drop_snaps_to_the_nearest_spot() {
        let drop = |x, y| nearest_corner(Rect { x, y, w: 300, h: 40 }, SCREEN, 1.0);
        assert_eq!(drop(50, 900), "bottom-left");
        assert_eq!(drop(1500, 30), "top-right");
        assert_eq!(drop(900, 300), "top-center");
        assert_eq!(drop(10, 520), "middle-left");
        assert_eq!(drop(1880, 500), "middle-right");
        assert_eq!(drop(1600, 1000), "bottom-right");
    }

    #[test]
    fn leaving_the_screen_tucks_the_bar_away() {
        let at = |mouse, x, y| tuck_edge(mouse, Rect { x, y, w: 300, h: 90 }, SCREEN, &[], 1.0);
        assert_eq!(at((0.0, 540.0), -27, 470), Some(("left", 500)));
        assert_eq!(at((960.0, 1.0), 933, -69), Some(("top", 500)));
        assert_eq!(at((1800.0, 540.0), 1773, 470), Some(("right", 500)), "more than half outside");
        assert_eq!(at((480.0, 1079.0), 453, 1010), Some(("bottom", 250)));
        assert_eq!(at((31.0, 540.0), 4, 470), None, "sitting at the edge is not leaving");
        assert_eq!(at((960.0, 74.0), 933, 4), None);
    }

    #[test]
    fn the_bar_comes_back_next_to_where_halo_peeks() {
        assert_eq!(corner_near("left", 763), "bottom-left");
        assert_eq!(corner_near("left", 500), "middle-left");
        assert_eq!(corner_near("right", 100), "top-right");
        assert_eq!(corner_near("top", 500), "top-center");
        assert_eq!(corner_near("top", 1000), "top-right");
        assert_eq!(corner_near("bottom", 900), "bottom-right");
    }

    #[test]
    fn crossing_to_another_monitor_does_not_tuck() {
        let second = Rect { x: 1920, y: 0, w: 2560, h: 1440 };
        let bar = Rect { x: 1890, y: 470, w: 300, h: 90 };
        assert_eq!(tuck_edge((1917.0, 540.0), bar, SCREEN, &[second], 1.0), None);
    }

    #[test]
    fn tucked_helper_is_flush_with_its_edge_and_stays_on_screen() {
        let area = Rect { x: 0, y: 0, w: 1920, h: 1032 };
        assert_eq!(place_tucked("left", 500, area, 40, 60), (0, 486));
        assert_eq!(place_tucked("right", 0, area, 40, 60), (1880, 0));
        assert_eq!(place_tucked("bottom", 1000, area, 60, 40), (1860, 992));
        assert_eq!(place_tucked("top", 500, area, 60, 40), (930, 0));
    }
}
