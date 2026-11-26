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

pub(crate) fn layout(commits: &[GraphInput]) -> Vec<GraphRow> {
    let mut slots: Vec<Slot> = Vec::new();
    let mut next_color: u8 = 0;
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
    rows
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
}
