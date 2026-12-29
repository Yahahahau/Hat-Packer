use std::{collections::{hash_map::DefaultHasher, HashMap}, hash::{Hash, Hasher}};

use image::{ImageEncoder, GenericImageView, imageops};

use crate::algorithms::spritesheetpackers::growingpacker::TransformInfo;

pub fn set_panic_hook() {
    // When the `console_error_panic_hook` feature is enabled, we can call the
    // `set_panic_hook` function at least once during initialization, and then
    // we will get better error messages if our code ever panics.
    //
    // For more details see
    // https://github.com/rustwasm/console_error_panic_hook#readme
    #[cfg(feature = "console_error_panic_hook")]
    console_error_panic_hook::set_once();
}

pub fn encode_image_as_png(img: &image::DynamicImage) -> Vec<u8>
{
    let mut out_vec = Vec::new();
    let png_encoder = image::codecs::png::PngEncoder::new(&mut out_vec);
    png_encoder.write_image(img.as_bytes(), img.width(), img.height(), img.color()).expect("Error writing png to buffer!");
    out_vec
}

pub fn get_hash_from_image_bytes(img_bytes: &[u8]) -> u64
{
    let mut hasher = DefaultHasher::new();
    img_bytes.hash(&mut hasher);
    hasher.finish()
}

/// A Rust port of the `getbbox()` function from Python's PIL library
/// 
/// Returns a tuple containing (left, top, right, bottom) coords of the image. If the entire image is transparent (aka less than the `alpha_threshold`) then it returns `None`
/// 
/// Refer [`GETBBOX`](https://github.com/python-pillow/Pillow/blob/7e8b11b1593583069bd12ba1d541a42940d669f6/src/libImaging/GetBBox.c#L33) for the main reference behind this algorithm
pub fn get_bounding_box(img: &image::DynamicImage, alpha_threshold: Option<u8>) -> Option<(u32, u32, u32, u32)>
{
    let alpha_threshold = alpha_threshold.unwrap_or(0);
    let mut bb_left: u32 = img.width();
    let mut bb_right: u32 = 0;
    let mut bb_top: i64 = -1;
    let mut bb_bottom: u32 = 0;
    for (x, y, color) in img.pixels()
    {
        if color.0[3] > alpha_threshold
        {
            if x < bb_left
            {
                bb_left = x;
            }

            if x >= bb_right {
                bb_right = x + 1;
            }

            if bb_top < 0
            {
                bb_top = y as i64;
            }
            bb_bottom = y + 1;
        }
    }

    if bb_top < 0
    {
        return None;
    }

    Some((bb_left, bb_top as u32, bb_right, bb_bottom))
}

/// Scale and position of a frame inside its (smaller) texture: output = input * scale + shift.
/// `shift` is the part of the position that is smaller than one pixel (0..1).
#[derive(Clone, Copy)]
pub struct Placement { pub scale_x: f32, pub scale_y: f32, pub shift_x: f32, pub shift_y: f32 }

fn catmull_rom(x: f32) -> f32
{
    let x = x.abs();
    if x < 1.0 { (1.5 * x - 2.5) * x * x + 1.0 }
    else if x < 2.0 { ((-0.5 * x + 2.5) * x - 4.0) * x + 2.0 }
    else { 0.0 }
}

/// For every output pixel: first input pixel + weights. Weights that fall outside the image still count
/// (as transparent), so an outline that touches the border keeps its real position.
fn kernel(out: u32, input: u32, scale: f32, shift: f32) -> Vec<(usize, Vec<f32>)>
{
    let stretch = (1.0 / scale).max(1.0);
    let radius = 2.0 * stretch;
    (0..out).map(|i| {
        let center = (i as f32 + 0.5 - shift) / scale - 0.5;
        let (from, to) = ((center - radius).ceil() as i64, (center + radius).floor() as i64);
        let all: Vec<f32> = (from..=to).map(|k| catmull_rom((k as f32 - center) / stretch)).collect();
        let sum: f32 = all.iter().sum();
        let first = from.max(0);
        let inside = all.iter().enumerate()
            .filter(|(k, _)| { let q = from + *k as i64; q >= 0 && q < input as i64 })
            .map(|(_, w)| w / sum).collect();
        (first as usize, inside)
    }).collect()
}

/// Smooth resize for painted / vector-style art with an exact (sub-pixel) position, so an animation does not
/// shiver when its texture is stored smaller. Colours are weighted by their alpha, so the (usually black)
/// colour of transparent pixels never bleeds into the outline as a dark fringe.
pub fn resample(img: &image::DynamicImage, width: u32, height: u32, p: Placement) -> image::DynamicImage
{
    let src = img.to_rgba8();
    let (sw, sh) = src.dimensions();
    let (kx, ky) = (kernel(width, sw, p.scale_x, p.shift_x), kernel(height, sh, p.scale_y, p.shift_y));
    let raw = src.as_raw();
    // rows first, into a width x sh buffer of premultiplied colours
    let mut mid = vec![0f32; (width * sh * 4) as usize];
    for y in 0..sh as usize
    {
        for (x, (first, w)) in kx.iter().enumerate()
        {
            let mut c = [0f32; 4];
            for (k, w) in w.iter().enumerate()
            {
                let o = (y * sw as usize + first + k) * 4;
                let a = raw[o + 3] as f32 * w;
                c[0] += raw[o] as f32 * a; c[1] += raw[o + 1] as f32 * a; c[2] += raw[o + 2] as f32 * a; c[3] += a;
            }
            let o = (y * width as usize + x) * 4;
            mid[o..o + 4].copy_from_slice(&c);
        }
    }
    let mut out = image::RgbaImage::new(width, height);
    for (y, (first, w)) in ky.iter().enumerate()
    {
        for x in 0..width as usize
        {
            let mut c = [0f32; 4];
            for (k, w) in w.iter().enumerate()
            {
                let o = ((first + k) * width as usize + x) * 4;
                for n in 0..4 { c[n] += mid[o + n] * w; }
            }
            // less than half an alpha step: empty (keeps the trimmed box tight)
            if c[3] < 0.5 { continue; }
            let px = out.get_pixel_mut(x as u32, y as u32);
            for n in 0..3 { px.0[n] = (c[n] / c[3]).round().clamp(0.0, 255.0) as u8; }
            px.0[3] = c[3].round().clamp(0.0, 255.0) as u8;
        }
    }
    image::DynamicImage::ImageRgba8(out)
}

/// `place` = None: hard pixels (as always). Some: smooth, at an exact position.
pub fn transform_image(img: image::DynamicImage, img_transform: TransformInfo, place: Option<Placement>) -> image::DynamicImage
{
    let flip = |mut im: image::DynamicImage| {
        if img_transform.flip_x { im = im.fliph(); }
        if img_transform.flip_y { im = im.flipv(); }
        im
    };
    if let Some(p) = place
    {
        // the exact position belongs to the picture as it is shown, so it is flipped first
        let shown = flip(img);
        let same = p.scale_x == 1.0 && p.scale_y == 1.0 && p.shift_x == 0.0 && p.shift_y == 0.0
            && img_transform.new_width == shown.width() && img_transform.new_height == shown.height();
        return if same { shown } else { resample(&shown, img_transform.new_width, img_transform.new_height, p) };
    }
    // first we scale then we flip
    let mut new_img = img;
    if img_transform.new_width != new_img.width() || img_transform.new_height != new_img.height()
    {
        new_img = new_img.resize_exact(
            img_transform.new_width, 
            img_transform.new_height, 
            imageops::FilterType::Nearest
        );
    }
    flip(new_img)
}

pub fn pad_image_uniform(img: image::DynamicImage, padding: u32) -> image::DynamicImage
{
    let mut padded_img = image::DynamicImage::new_rgba8(img.width() + 2*padding, img.height() + 2*padding);
    imageops::overlay(&mut padded_img, &img, padding as i64, padding as i64);
    padded_img
}

pub struct PrefixCounter
{
    prefix_map: HashMap<String, u32>
}

impl PrefixCounter {
    pub fn new() -> Self
    {
        Self { prefix_map: HashMap::new() }
    }

    pub fn add_prefix(&mut self, prefix: &str) -> u32
    {
        if self.prefix_map.contains_key(prefix)
        {
            let prev = *self.prefix_map.get(prefix).expect("Should have a number here");
            self.prefix_map.insert(prefix.to_string(), prev + 1);
            return prev + 1;
        }
        else
        {
            self.prefix_map.insert(prefix.to_string(), 0);
            return 0;
        }
    }
}

#[derive(Debug)]
pub struct PackError;

impl std::fmt::Display for PackError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "An error occurred while packing. Most likely due to invalid sorting")
    }
}
impl std::error::Error for PackError {}