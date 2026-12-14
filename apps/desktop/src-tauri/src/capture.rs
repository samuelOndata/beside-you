//! One screenshot when the key is released. It stays in memory: it is never written to disk.
//! The notch and overlay windows are "content protected", so they don't appear in it.

use base64::Engine;
use image::{DynamicImage, ImageFormat, RgbaImage};
use std::io::Cursor;

/// Longest side sent to the model. Boxes are fractions, so downscaling costs no accuracy
/// in where things are, and it makes local models much faster.
pub const MAX_SIDE: u32 = 1280;

/// Capture the monitor containing the given physical point.
pub fn capture_monitor_at(x: i32, y: i32) -> Result<RgbaImage, String> {
    let monitor = xcap::Monitor::from_point(x, y).map_err(|e| format!("no screen at that point: {e}"))?;
    monitor.capture_image().map_err(|e| format!("screen capture failed: {e}"))
}

/// Downscale so the longest side is at most `max_side`, drop transparency, encode as PNG.
pub fn encode_png(image: RgbaImage, max_side: u32) -> Result<Vec<u8>, String> {
    let mut img = DynamicImage::ImageRgba8(image);
    if img.width().max(img.height()) > max_side {
        img = img.resize(max_side, max_side, image::imageops::FilterType::Triangle);
    }
    let rgb = DynamicImage::ImageRgb8(img.to_rgb8());
    let mut bytes = Cursor::new(Vec::new());
    rgb.write_to(&mut bytes, ImageFormat::Png).map_err(|e| e.to_string())?;
    Ok(bytes.into_inner())
}

pub fn to_base64(bytes: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn large_images_are_downscaled_keeping_aspect_ratio() {
        let png = encode_png(RgbaImage::new(2560, 1440), MAX_SIDE).unwrap();
        let decoded = image::load_from_memory(&png).unwrap();
        assert_eq!((decoded.width(), decoded.height()), (1280, 720));
    }

    #[test]
    fn small_images_are_left_alone() {
        let png = encode_png(RgbaImage::new(800, 600), MAX_SIDE).unwrap();
        let decoded = image::load_from_memory(&png).unwrap();
        assert_eq!((decoded.width(), decoded.height()), (800, 600));
    }

    #[test]
    fn base64_is_standard_alphabet() {
        assert_eq!(to_base64(b"hi?"), "aGk/");
    }
}
