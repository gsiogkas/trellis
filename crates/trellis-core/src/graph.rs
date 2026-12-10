use serde::{Deserialize, Serialize};

use crate::model::{Fork, GraphRow};

#[derive(Debug, Clone)]
pub(crate) struct GraphInput {
    pub hash: String,
    pub parents: Vec<String>,
}

struct Slot {
    next: Option<String>,
    color: u8,
}

/// Lane state between history pages: which commit each open lane waits for,
/// its color, and the next color to hand out. Laying out page 2 from page 1's
/// state gives the same lanes as laying out both pages at once.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GraphState {
    pub lanes: Vec<Option<String>>,
    pub colors: Vec<u8>,
    pub next_color: u8,
}

pub(crate) fn layout(commits: &[GraphInput]) -> Vec<GraphRow> {
    layout_from(&GraphState::default(), commits).0
}

/// Lay out `commits` continuing from `state`; returns the rows and the state
/// for the next page. Rows are padded to this page's widest row only; the UI
/// aligns pages to the widest row it has loaded.
pub(crate) fn layout_from(
    state: &GraphState,
    commits: &[GraphInput],
) -> (Vec<GraphRow>, GraphState) {
    let mut slots: Vec<Slot> = state
        .lanes
        .iter()
        .enumerate()
        .map(|(index, next)| Slot {
            next: next.clone(),
            color: state.colors.get(index).copied().unwrap_or(0),
        })
        .collect();
    let mut next_color: u8 = state.next_color;
    let mut rows = Vec::with_capacity(commits.len());

    for commit in commits {
        let found = slots
            .iter()
            .position(|slot| slot.next.as_deref() == Some(commit.hash.as_str()));
        let lane = if let Some(index) = found {
            index
        } else if let Some(index) = slots.iter().position(|slot| slot.next.is_none()) {
            slots[index].color = next_color % 8;
            next_color = next_color.wrapping_add(1);
            index
        } else {
            let color = next_color % 8;
            next_color = next_color.wrapping_add(1);
            slots.push(Slot { next: None, color });
            slots.len() - 1
        };
        let color = slots[lane].color;
        let top: Vec<Option<u8>> = slots
            .iter()
            .map(|slot| slot.next.as_ref().map(|_| slot.color))
            .collect();
        let occupied: Vec<bool> = top.iter().map(|item| item.is_some()).collect();

        slots[lane].next = None;
        let mut forks = Vec::new();
        for (parent_index, parent) in commit.parents.iter().enumerate() {
            if let Some(existing) = slots
                .iter()
                .position(|slot| slot.next.as_deref() == Some(parent.as_str()))
            {
                if existing != lane {
                    forks.push(Fork {
                        from: lane as u16,
                        to: existing as u16,
                        color,
                    });
                }
            } else if parent_index == 0 {
                slots[lane].next = Some(parent.clone());
                slots[lane].color = color;
            } else {
                let new_lane =
                    if let Some(index) = slots.iter().position(|slot| slot.next.is_none()) {
                        index
                    } else {
                        slots.push(Slot {
                            next: None,
                            color: 0,
                        });
                        slots.len() - 1
                    };
                let new_color = next_color % 8;
                next_color = next_color.wrapping_add(1);
                slots[new_lane].color = new_color;
                slots[new_lane].next = Some(parent.clone());
                forks.push(Fork {
                    from: lane as u16,
                    to: new_lane as u16,
                    color: new_color,
                });
            }
        }

        let mut bottom: Vec<Option<u8>> = slots
            .iter()
            .map(|slot| slot.next.as_ref().map(|_| slot.color))
            .collect();
        for fork in &forks {
            let to = fork.to as usize;
            let was_occupied = occupied.get(to).copied().unwrap_or(false);
            if !was_occupied && to < bottom.len() {
                bottom[to] = None;
            }
        }

        let columns = top.len().max(bottom.len()).max(lane + 1);
        let mut top = top;
        top.resize(columns, None);
        bottom.resize(columns, None);
        rows.push(GraphRow {
            lane: lane as u16,
            color,
            columns: columns as u16,
            top,
            bottom,
            forks,
        });

        while slots.last().is_some_and(|slot| slot.next.is_none()) {
            slots.pop();
        }
    }

    let width = rows.iter().map(|row| row.columns).max().unwrap_or(1);
    for row in &mut rows {
        row.top.resize(width as usize, None);
        row.bottom.resize(width as usize, None);
        row.columns = width;
    }
    let state = GraphState {
        lanes: slots.iter().map(|slot| slot.next.clone()).collect(),
        colors: slots.iter().map(|slot| slot.color).collect(),
        next_color,
    };
    (rows, state)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn commit(hash: &str, parents: &[&str]) -> GraphInput {
        GraphInput {
            hash: hash.into(),
            parents: parents.iter().map(|parent| (*parent).to_string()).collect(),
        }
    }

    #[test]
    fn linear_history_stays_on_one_lane() {
        let rows = layout(&[commit("a", &["b"]), commit("b", &["c"]), commit("c", &[])]);
        assert!(rows.iter().all(|row| row.lane == 0));
        assert!(rows.iter().all(|row| row.forks.is_empty()));
    }

    #[test]
    fn merge_opens_a_side_lane() {
        let rows = layout(&[
            commit("m", &["a", "b"]),
            commit("a", &["c"]),
            commit("b", &["c"]),
            commit("c", &[]),
        ]);
        assert_eq!(rows[0].lane, 0);
        assert_eq!(rows[0].forks.len(), 1);
        assert_eq!(rows[0].forks[0].to, 1);
        assert_eq!(rows[1].lane, 0);
        assert_eq!(rows[2].lane, 1);
        assert!(rows[2].forks.iter().any(|fork| fork.to == 0));
        assert_eq!(rows[3].lane, 0);
    }

    #[test]
    fn two_tips_share_a_parent() {
        let rows = layout(&[commit("b", &["c"]), commit("a", &["c"]), commit("c", &[])]);
        assert_eq!(rows[0].lane, 0);
        assert_eq!(rows[1].lane, 1);
        assert!(
            rows[1]
                .forks
                .iter()
                .any(|fork| fork.from == 1 && fork.to == 0)
        );
        assert_eq!(rows[2].lane, 0);
    }

    /// A busy history: three branch tips, a main line, and side branches that
    /// fork 20 commits below their merge so several are open at once, plus an
    /// unrelated root.
    fn busy_history(n: usize) -> Vec<GraphInput> {
        let mut commits = vec![
            commit("tip-a", &["m3"]),
            commit("tip-b", &["m9"]),
            commit("tip-c", &["m17"]),
        ];
        for i in 0..n {
            let me = format!("m{i}");
            let next = format!("m{}", i + 1);
            if i % 6 == 0 && i + 20 < n {
                commits.push(commit(&me, &[&next, &format!("s{i}")]));
            } else if i + 1 < n {
                commits.push(commit(&me, &[&next]));
            } else {
                commits.push(commit(&me, &[]));
            }
            // The side branch merged at m(i-4) sits here in topo order and
            // forks from m(i+16).
            if i >= 4 && (i - 4) % 6 == 0 && i - 4 + 20 < n {
                let side = format!("s{}", i - 4);
                commits.push(commit(&side, &[&format!("m{}", i + 16)]));
            }
        }
        commits.push(commit("orphan", &[]));
        commits
    }

    fn trimmed(row: &GraphRow) -> (u16, u8, Vec<Option<u8>>, Vec<Option<u8>>, usize) {
        let trim = |cells: &[Option<u8>]| {
            let mut cells = cells.to_vec();
            while cells.last() == Some(&None) {
                cells.pop();
            }
            cells
        };
        (
            row.lane,
            row.color,
            trim(&row.top),
            trim(&row.bottom),
            row.forks.len(),
        )
    }

    #[test]
    fn pages_continue_the_same_lanes_as_one_layout() {
        let commits = busy_history(120);
        let whole = layout(&commits);
        // The fixture must exercise forks and several lanes, or this proves nothing.
        assert!(whole.iter().filter(|row| !row.forks.is_empty()).count() > 10);
        assert!(whole.iter().map(|row| row.lane).max().unwrap_or(0) >= 2);
        for page in [1, 7, 13, 50] {
            let mut state = GraphState::default();
            let mut paged = Vec::new();
            for chunk in commits.chunks(page) {
                let (rows, next) = layout_from(&state, chunk);
                paged.extend(rows);
                state = next;
            }
            assert_eq!(paged.len(), whole.len());
            for (index, (a, b)) in whole.iter().zip(&paged).enumerate() {
                assert_eq!(trimmed(a), trimmed(b), "page size {page}, row {index}");
                assert_eq!(a.forks, b.forks, "page size {page}, row {index}");
            }
        }
    }

    #[test]
    fn graph_state_round_trips_through_json() {
        let (_, state) = layout_from(&GraphState::default(), &busy_history(30)[..20]);
        let text = serde_json::to_string(&state).unwrap();
        let back: GraphState = serde_json::from_str(&text).unwrap();
        assert_eq!(state, back);
    }
}
