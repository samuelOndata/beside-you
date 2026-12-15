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
}
