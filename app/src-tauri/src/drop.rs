//! Files dragged onto the eyes or the bar (SPEC §4, "Dropping files").
//!
//! The webview's own drag and drop is on (Tauri's default), so the shell gets the paths, not the
//! page. Events on the `ui` channel:
//! - `{ kind: "drag", over: true }` when files come over the window, `over: false` when they
//!   leave or land, so the eyes can look up at them;
//! - `{ kind: "drop", image?, paths }` once they land: the first picture's bytes, for the UI to
//!   scale and attach, and every other path, for the message.
//!
//! Only paths the OS handed over in a drop are read, and only pictures, up to `IMAGE_CAP`.

use std::path::{Path, PathBuf};

use base64::Engine as _;
use serde::Serialize;
use serde_json::json;
use tauri::{AppHandle, DragDropEvent, Emitter};

/// The largest picture read off disk; bigger ones go in as a path.
const IMAGE_CAP: u64 = 25 * 1024 * 1024;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DroppedImage {
    path: String,
    name: String,
    mime_type: &'static str,
    /// base64 of the file as it is on disk; the UI scales and re-encodes it.
    data: String,
}

/// The type a picture is read as, by extension. `None` for anything else.
pub fn image_mime(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    Some(match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "bmp" => "image/bmp",
        _ => return None,
    })
}

/// Splits a drop: the first picture (if any) is attached, everything else goes in as a path.
pub fn split(paths: &[PathBuf]) -> (Option<&PathBuf>, Vec<&PathBuf>) {
    let first = paths.iter().position(|p| image_mime(p).is_some());
    let image = first.map(|i| &paths[i]);
    let rest = paths
        .iter()
        .enumerate()
        .filter(|(i, _)| Some(*i) != first)
        .map(|(_, p)| p)
        .collect();
    (image, rest)
}

fn read_image(path: &Path) -> Option<DroppedImage> {
    let mime_type = image_mime(path)?;
    let meta = std::fs::metadata(path).ok()?;
    if !meta.is_file() || meta.len() > IMAGE_CAP {
        return None;
    }
    let bytes = std::fs::read(path).ok()?;
    Some(DroppedImage {
        path: path.display().to_string(),
        name: path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_default(),
        mime_type,
        data: base64::engine::general_purpose::STANDARD.encode(bytes),
    })
}

pub fn on_drag_drop(app: &AppHandle, event: &DragDropEvent) {
    let emit = |payload: serde_json::Value| {
        let _ = app.emit_to(crate::window::MAIN, "ui", &payload);
    };
    match event {
        DragDropEvent::Enter { paths, .. } if !paths.is_empty() => {
            emit(json!({ "kind": "drag", "over": true }));
        }
        DragDropEvent::Leave => emit(json!({ "kind": "drag", "over": false })),
        DragDropEvent::Drop { paths, .. } => {
            emit(json!({ "kind": "drag", "over": false }));
            if paths.is_empty() {
                return;
            }
            let paths = paths.clone();
            let app = app.clone();
            // Reading a big picture shouldn't hold up the event loop.
            std::thread::spawn(move || {
                let (image, rest) = split(&paths);
                let read = image.and_then(|p| read_image(p));
                let mut others: Vec<String> =
                    rest.iter().map(|p| p.display().to_string()).collect();
                // A picture too big (or unreadable) to attach still goes in, as its path.
                if let (Some(p), None) = (image, &read) {
                    others.insert(0, p.display().to_string());
                }
                let _ = app.emit_to(
                    crate::window::MAIN,
                    "ui",
                    &json!({ "kind": "drop", "image": read, "paths": others }),
                );
            });
        }
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pictures_by_extension() {
        assert_eq!(image_mime(Path::new("a/b.PNG")), Some("image/png"));
        assert_eq!(image_mime(Path::new("photo.jpeg")), Some("image/jpeg"));
        assert_eq!(image_mime(Path::new("x.webp")), Some("image/webp"));
        assert_eq!(image_mime(Path::new("notes.txt")), None);
        assert_eq!(image_mime(Path::new("folder")), None);
    }

    #[test]
    fn first_picture_is_attached_and_the_rest_are_paths() {
        let paths: Vec<PathBuf> = ["a.txt", "b.png", "c.jpg", "d"]
            .iter()
            .map(PathBuf::from)
            .collect();
        let (image, rest) = split(&paths);
        assert_eq!(image, Some(&PathBuf::from("b.png")));
        let rest: Vec<_> = rest.iter().map(|p| p.to_str().unwrap()).collect();
        assert_eq!(rest, ["a.txt", "c.jpg", "d"]);
    }

    #[test]
    fn no_picture_means_all_paths() {
        let paths = vec![PathBuf::from("a.pdf")];
        let (image, rest) = split(&paths);
        assert!(image.is_none());
        assert_eq!(rest.len(), 1);
    }
}
