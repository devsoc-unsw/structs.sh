use super::{Location, Variable};
use std::collections::HashMap;
use std::ops::Range;

type Position = (u64, u64);
pub(super) type Blocks<'a> = HashMap<(&'a str, u64), Range<Position>>;

/// Rows from staticScopes.ts: name, declaration line and column, closing brace line and column.
pub(super) fn parse(bytes: &[u8]) -> Blocks<'_> {
    std::str::from_utf8(bytes)
        .unwrap_or_default()
        .lines()
        .filter_map(|row| {
            let mut fields = row.split_whitespace();
            let name = fields.next()?;
            let mut number = || fields.next()?.parse::<u64>().ok();
            let start = (number()?, number()?);
            let end = (number()?, number()?);
            Some(((name, start.0), start..end))
        })
        .collect()
}

pub(super) fn apply(blocks: &Blocks, variables: &mut Vec<Variable>, line: u32, column: u64) {
    if blocks.is_empty() {
        return;
    }
    let mut active = Vec::new();
    variables.retain(|var| {
        if matches!(var.location, Location::Address(_))
            && let Some(block) = blocks.get(&(var.name.as_str(), var.line))
        {
            if !block.contains(&(u64::from(line), column)) {
                return false;
            }
            active.push((var.name.clone(), var.line));
        }
        true
    });
    // Parameters and earlier locals are hidden. A still deeper local wins.
    variables.retain(|var| {
        !active
            .iter()
            .any(|(name, at)| var.name == *name && var.line < *at)
    });
}
