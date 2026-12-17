//! Saving the running notes as a Markdown file, only when the user asks. They go in a
//! "Halo notes" folder in the user's Documents.

use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

/// Only plain names such as `halo-notes-2026-12-17-2041.md`, so nothing is written elsewhere.
fn is_plain_md_name(name: &str) -> bool {
    name.ends_with(".md")
        && name.len() <= 80
        && !name.starts_with('.')
        && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.')
}

/// Write the notes into `folder`, without replacing an earlier file of the same name.
fn write_notes(folder: &Path, name: &str, markdown: &str) -> Result<PathBuf, String> {
    if !is_plain_md_name(name) {
        return Err("That isn't a notes file name".into());
    }
    std::fs::create_dir_all(folder).map_err(|e| format!("Couldn't make the notes folder: {e}"))?;
    let stem = name.trim_end_matches(".md");
    let mut path = folder.join(name);
    let mut n = 2;
    while path.exists() {
        path = folder.join(format!("{stem}-{n}.md"));
        n += 1;
    }
    std::fs::write(&path, markdown).map_err(|e| format!("Couldn't save the notes: {e}"))?;
    Ok(path)
}

/// Save the notes in Documents/Halo notes and say where they went.
#[tauri::command]
pub(crate) fn save_notes(app: AppHandle, markdown: String, name: String) -> Result<String, String> {
    if markdown.len() > 2_000_000 {
        return Err("The notes are too long to save".into());
    }
    let documents = app.path().document_dir().map_err(|e| format!("No Documents folder: {e}"))?;
    let path = write_notes(&documents.join("Halo notes"), &name, &markdown)?;
    Ok(path.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_stay_in_the_folder() {
        assert!(is_plain_md_name("halo-notes-2026-12-17-2041.md"));
        assert!(!is_plain_md_name("../evil.md"));
        assert!(!is_plain_md_name("notes.txt"));
        assert!(!is_plain_md_name("a\\b.md"));
        assert!(!is_plain_md_name(".md"));
    }

    #[test]
    fn saving_twice_keeps_both() {
        let dir = std::env::temp_dir().join(format!("halo-notes-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let first = write_notes(&dir, "n.md", "# one\n").unwrap();
        let second = write_notes(&dir, "n.md", "# two\n").unwrap();
        assert_ne!(first, second);
        assert_eq!(std::fs::read_to_string(first).unwrap(), "# one\n");
        assert_eq!(std::fs::read_to_string(second).unwrap(), "# two\n");
        let _ = std::fs::remove_dir_all(&dir);
    }
}
