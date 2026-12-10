use crate::model::{Diff, DiffFile, DiffHunk, DiffLine};

#[derive(Debug)]
pub(crate) struct RawHunk {
    pub header_line: String,
    pub body: Vec<String>,
    pub view: DiffHunk,
}

#[derive(Debug)]
pub(crate) struct RawFile {
    pub path: String,
    pub old_path: Option<String>,
    pub binary: bool,
    pub header: Vec<String>,
    pub hunks: Vec<RawHunk>,
}

#[derive(Debug)]
pub(crate) struct RawDiff {
    pub files: Vec<RawFile>,
    pub truncated: bool,
}

impl RawDiff {
    pub(crate) fn view(&self) -> Diff {
        Diff {
            truncated: self.truncated,
            files: self
                .files
                .iter()
                .map(|file| DiffFile {
                    path: file.path.clone(),
                    old_path: file.old_path.clone(),
                    binary: file.binary,
                    additions: file.view_counts().0,
                    deletions: file.view_counts().1,
                    hunks: file.hunks.iter().map(|hunk| hunk.view.clone()).collect(),
                })
                .collect(),
        }
    }

    pub(crate) fn patch_for(&self, path: &str, hunk_index: usize) -> Option<String> {
        let file = self.files.iter().find(|file| file.path == path)?;
        let hunk = file.hunks.get(hunk_index)?;
        let mut lines = file.header.clone();
        lines.push(hunk.header_line.clone());
        lines.extend(hunk.body.iter().cloned());
        let mut patch = lines.join("\n");
        patch.push('\n');
        Some(patch)
    }

    /// Build a patch that stages or unstages only the selected change lines
    /// inside one hunk. `line_indices` indexes into `DiffHunk.lines`.
    pub(crate) fn patch_for_lines(
        &self,
        path: &str,
        hunk_index: usize,
        line_indices: &[usize],
    ) -> Option<String> {
        let file = self.files.iter().find(|file| file.path == path)?;
        let hunk = file.hunks.get(hunk_index)?;
        if hunk.body.len() != hunk.view.lines.len() {
            return None;
        }
        let selected: std::collections::BTreeSet<usize> = line_indices.iter().copied().collect();
        if selected.is_empty() {
            return None;
        }
        let mut body = Vec::new();
        let mut old_count = 0u32;
        let mut new_count = 0u32;
        for (index, (raw, view)) in hunk.body.iter().zip(hunk.view.lines.iter()).enumerate() {
            match view.kind.as_str() {
                "ctx" | "meta" => {
                    body.push(raw.clone());
                    if view.kind == "ctx" {
                        old_count += 1;
                        new_count += 1;
                    }
                }
                // Unselected additions are left out of the partial patch.
                "add" if selected.contains(&index) => {
                    body.push(raw.clone());
                    new_count += 1;
                }
                "del" => {
                    if selected.contains(&index) {
                        body.push(raw.clone());
                        old_count += 1;
                    } else {
                        // Keep the old text in the index / worktree side that is
                        // not being changed by this partial apply.
                        let text = view.text.as_str();
                        body.push(format!(" {text}"));
                        old_count += 1;
                        new_count += 1;
                    }
                }
                _ => {}
            }
        }
        if body.is_empty() || (old_count == 0 && new_count == 0) {
            return None;
        }
        let header = if old_count == 0 {
            format!(
                "@@ -{},0 +{},{} @@",
                hunk.view.old_start.saturating_sub(1),
                hunk.view.new_start,
                new_count
            )
        } else if new_count == 0 {
            format!(
                "@@ -{},{} +{},0 @@",
                hunk.view.old_start,
                old_count,
                hunk.view.new_start.saturating_sub(1)
            )
        } else {
            format!(
                "@@ -{},{} +{},{} @@",
                hunk.view.old_start, old_count, hunk.view.new_start, new_count
            )
        };
        let mut lines = file.header.clone();
        lines.push(header);
        lines.extend(body);
        let mut patch = lines.join("\n");
        patch.push('\n');
        Some(patch)
    }
}

impl RawFile {
    fn view_counts(&self) -> (u32, u32) {
        let mut additions = 0;
        let mut deletions = 0;
        for hunk in &self.hunks {
            for line in &hunk.view.lines {
                if line.kind == "add" {
                    additions += 1;
                } else if line.kind == "del" {
                    deletions += 1;
                }
            }
        }
        (additions, deletions)
    }
}

pub(crate) fn parse_diff(text: &str, truncated: bool) -> RawDiff {
    let mut files: Vec<RawFile> = Vec::new();
    let mut current: Option<RawFile> = None;
    let mut hunk: Option<RawHunk> = None;

    for raw_line in text.split('\n') {
        let line = raw_line.strip_suffix('\r').unwrap_or(raw_line);
        if line.is_empty() {
            continue;
        }
        if line.starts_with("diff --git ") {
            push_hunk(&mut current, hunk.take());
            if let Some(file) = current.as_mut() {
                assign_paths(file);
            }
            push_file(&mut files, current.take());
            current = Some(RawFile {
                path: String::new(),
                old_path: None,
                binary: false,
                header: vec![line.to_string()],
                hunks: Vec::new(),
            });
            continue;
        }
        let Some(file) = current.as_mut() else {
            continue;
        };
        if file.binary {
            continue;
        }
        if line.starts_with("Binary files ") || line.starts_with("GIT binary patch") {
            push_hunk(&mut current, hunk.take());
            if let Some(file) = current.as_mut() {
                file.binary = true;
                file.header.push(line.to_string());
                assign_paths(file);
            }
            continue;
        }
        if line.starts_with("@@") {
            push_hunk(&mut current, hunk.take());
            let Some(file) = current.as_mut() else {
                continue;
            };
            assign_paths(file);
            if let Some(parsed) = start_hunk(line) {
                hunk = Some(parsed);
            }
            continue;
        }
        if let Some(active) = hunk.as_mut() {
            active.body.push(line.to_string());
            push_diff_line(active, line);
        } else {
            file.header.push(line.to_string());
        }
    }
    push_hunk(&mut current, hunk.take());
    if let Some(file) = current.as_mut() {
        assign_paths(file);
    }
    push_file(&mut files, current.take());
    RawDiff { files, truncated }
}

fn push_file(files: &mut Vec<RawFile>, file: Option<RawFile>) {
    if let Some(file) = file
        && (!file.path.is_empty() || file.binary)
    {
        files.push(file);
    }
}

fn push_hunk(file: &mut Option<RawFile>, hunk: Option<RawHunk>) {
    if let (Some(file), Some(hunk)) = (file.as_mut(), hunk) {
        file.hunks.push(hunk);
    }
}

fn start_hunk(line: &str) -> Option<RawHunk> {
    let (old_start, old_lines, new_start, new_lines) = parse_hunk_header(line)?;
    Some(RawHunk {
        header_line: line.to_string(),
        body: Vec::new(),
        view: DiffHunk {
            header: line.to_string(),
            old_start,
            old_lines,
            new_start,
            new_lines,
            lines: Vec::new(),
        },
    })
}

fn push_diff_line(hunk: &mut RawHunk, line: &str) {
    if line.starts_with('\\') {
        hunk.view.lines.push(DiffLine {
            kind: "meta".into(),
            text: line.to_string(),
            old_no: None,
            new_no: None,
        });
        return;
    }
    let (kind, text) = if let Some(text) = line.strip_prefix('+') {
        ("add", text)
    } else if let Some(text) = line.strip_prefix('-') {
        ("del", text)
    } else if let Some(text) = line.strip_prefix(' ') {
        ("ctx", text)
    } else if line.is_empty() {
        ("ctx", "")
    } else {
        return;
    };
    let old_no = if kind == "add" {
        None
    } else {
        next_old(&hunk.view)
    };
    let new_no = if kind == "del" {
        None
    } else {
        next_new(&hunk.view)
    };
    hunk.view.lines.push(DiffLine {
        kind: kind.into(),
        text: text.to_string(),
        old_no,
        new_no,
    });
}

fn next_old(hunk: &DiffHunk) -> Option<u32> {
    if hunk.old_start == 0 && hunk.old_lines == 0 {
        return None;
    }
    let used = hunk
        .lines
        .iter()
        .filter(|line| line.old_no.is_some())
        .count() as u32;
    Some(hunk.old_start + used)
}

fn next_new(hunk: &DiffHunk) -> Option<u32> {
    if hunk.new_start == 0 && hunk.new_lines == 0 {
        return None;
    }
    let used = hunk
        .lines
        .iter()
        .filter(|line| line.new_no.is_some())
        .count() as u32;
    Some(hunk.new_start + used)
}

fn parse_hunk_header(line: &str) -> Option<(u32, u32, u32, u32)> {
    let rest = line.strip_prefix("@@ ")?;
    let (ranges, _) = rest.split_once(" @@")?;
    let mut parts = ranges.split_whitespace();
    let old = parts.next()?;
    let new = parts.next()?;
    let (old_start, old_lines) = parse_range(old)?;
    let (new_start, new_lines) = parse_range(new)?;
    Some((old_start, old_lines, new_start, new_lines))
}

fn parse_range(token: &str) -> Option<(u32, u32)> {
    let token = token.trim_start_matches(['-', '+']);
    if let Some((start, count)) = token.split_once(',') {
        Some((start.parse().ok()?, count.parse().ok()?))
    } else {
        Some((token.parse().ok()?, 1))
    }
}

fn assign_paths(file: &mut RawFile) {
    if !file.path.is_empty() {
        return;
    }
    let mut old_path = None;
    let mut new_path = None;
    let mut rename_from = None;
    let mut rename_to = None;
    for line in &file.header {
        if let Some(rest) = line.strip_prefix("rename from ") {
            rename_from = Some(rest.trim().to_string());
        } else if let Some(rest) = line.strip_prefix("rename to ") {
            rename_to = Some(rest.trim().to_string());
        } else if let Some(rest) = line.strip_prefix("--- ") {
            let path = strip_ab(&unquote(rest.trim()));
            if path != "/dev/null" && !path.is_empty() {
                old_path = Some(path);
            }
        } else if let Some(rest) = line.strip_prefix("+++ ") {
            let path = strip_ab(&unquote(rest.trim()));
            if path != "/dev/null" && !path.is_empty() {
                new_path = Some(path);
            }
        }
    }
    file.path = rename_to
        .or(new_path)
        .or(old_path.clone())
        .unwrap_or_default();
    file.old_path = rename_from.or(old_path).filter(|path| path != &file.path);
}

fn strip_ab(path: &str) -> String {
    path.strip_prefix("a/")
        .or_else(|| path.strip_prefix("b/"))
        .unwrap_or(path)
        .to_string()
}

fn unquote(value: &str) -> String {
    let Some(inner) = value
        .strip_prefix('"')
        .and_then(|rest| rest.strip_suffix('"'))
    else {
        return value.to_string();
    };
    inner.replace("\\\"", "\"").replace("\\\\", "\\")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_hunk_line_numbers() {
        let text = "\
diff --git a/a.txt b/a.txt
index 111..222 100644
--- a/a.txt
+++ b/a.txt
@@ -1,3 +1,4 @@
 one
-two
+TWO
+three
 four
";
        let diff = parse_diff(text, false).view();
        let file = &diff.files[0];
        assert_eq!(file.path, "a.txt");
        assert_eq!(file.additions, 2);
        assert_eq!(file.deletions, 1);
        let lines = &file.hunks[0].lines;
        assert_eq!(lines[0].old_no, Some(1));
        assert_eq!(lines[0].new_no, Some(1));
        assert_eq!(lines[1].kind, "del");
        assert_eq!(lines[1].old_no, Some(2));
        assert_eq!(lines[2].kind, "add");
        assert_eq!(lines[2].new_no, Some(2));
        assert_eq!(lines[4].text, "four");
        assert_eq!(lines[4].old_no, Some(3));
        assert_eq!(lines[4].new_no, Some(4));
    }
}
