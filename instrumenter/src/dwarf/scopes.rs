use std::ops::Range;

use gimli::{AttributeValue, EndianSlice, Expression, LittleEndian, UnitOffset};

use super::types::{Type, has_unusable_length};
use super::{Entry, FrameBase, Function, LEFT_OUT, Location, UnitReader, Variable};

pub(super) struct Scope {
    ranges: Vec<Range<u64>>,
    depth: usize,
    variables: Vec<Declared>,
    /// Those clang adds, which hold variable-length arrays' lengths.
    lengths: Vec<UnitOffset>,
}

struct Declared {
    /// The addresses it's listed at, or None for the whole scope.
    range: Option<Range<u64>>,
    variable: Variable,
}

/// The variables in scope at `address`: innermost scope first, and in the
/// order they're declared within each scope. The client keeps the first
/// variable of each name, so an inner one hides an outer one, and builds its
/// variable list in this order, the order recorded in
/// `client/src/Services/debugger/wasm/fixtures/gdb-variables.json`
/// (`i,xs,n,total` inside `sum`'s loop).
///
/// `static` variables come last. The debug info doesn't say which block each is
/// declared in, so static_scopes applies the source block bounds afterwards.
pub(super) fn visible(types: &[Type], scopes: &[Scope], address: u64) -> Vec<Variable> {
    let mut open: Vec<&Scope> = scopes
        .iter()
        .filter(|scope| scope.ranges.iter().any(|r| r.contains(&address)))
        .collect();
    open.sort_by_key(|scope| std::cmp::Reverse(scope.depth));

    let mut listed: Vec<Variable> = Vec::new();
    // Left out for their lengths, but still hiding outer variables.
    let mut left_out: Vec<&str> = Vec::new();
    for (index, scope) in open.iter().enumerate() {
        let lengths: Vec<UnitOffset> = open[index..]
            .iter()
            .flat_map(|scope| scope.lengths.iter().copied())
            .collect();
        let (unusable, usable): (Vec<&Variable>, Vec<&Variable>) = scope
            .variables
            .iter()
            .filter(|declared| declared.range.as_ref().is_none_or(|r| r.contains(&address)))
            .map(|declared| &declared.variable)
            .filter(|variable| !left_out.contains(&variable.name.as_str()))
            .partition(|variable| has_unusable_length(types, variable.ty, &lengths));
        listed.extend(usable.into_iter().cloned());
        left_out.extend(unusable.iter().map(|variable| variable.name.as_str()));
    }
    listed.sort_by_key(is_static);
    listed
}

fn is_static(variable: &Variable) -> bool {
    matches!(variable.location, Location::Address(_))
}

/// Removes the `static` variables the linker left out, and those that share a
/// name, as nothing says which of them a statement would mean.
fn remove_unclear_statics(variables: &mut Vec<Declared>) {
    let names: Vec<String> = variables
        .iter()
        .filter(|declared| is_static(&declared.variable))
        .map(|declared| declared.variable.name.clone())
        .collect();
    variables.retain(|Declared { variable, .. }| match variable.location {
        Location::Address(address) => {
            address != LEFT_OUT && names.iter().filter(|name| **name == variable.name).count() == 1
        }
        Location::Frame(_) | Location::Local(_) => true,
    });
}

impl<'a> UnitReader<'a, '_> {
    /// A function, and its scopes, its own outermost one included.
    pub(super) fn function(
        &mut self,
        node: gimli::EntriesTreeNode<EndianSlice<'a, LittleEndian>>,
        code_start: u32,
    ) -> gimli::Result<Option<(Function, Vec<Scope>)>> {
        let entry = node.entry();
        let Some(name) = self.string(entry, gimli::DW_AT_name)? else {
            return Ok(None);
        };
        let ranges = self.ranges(entry)?;
        if ranges.is_empty() {
            return Ok(None);
        }
        let frame_base = self.frame_base(entry)?;
        let function = Function {
            ranges: ranges
                .iter()
                .map(|r| code_start + r.start as u32..code_start + r.end as u32)
                .collect(),
            name,
            frame_base,
        };
        let mut scopes = vec![Scope {
            ranges,
            depth: 0,
            variables: Vec::new(),
            lengths: Vec::new(),
        }];
        self.scope(node, 0, &mut scopes)?;
        // clang puts every static variable here, whichever block it's declared in.
        remove_unclear_statics(&mut scopes[0].variables);
        Ok(Some((function, scopes)))
    }

    fn frame_base(&self, entry: &Entry) -> gimli::Result<Option<FrameBase>> {
        Ok(match entry.attr_value(gimli::DW_AT_frame_base)? {
            Some(AttributeValue::Exprloc(expression)) => {
                match expression.operations(self.unit.encoding()).next()? {
                    Some(gimli::Operation::WasmLocal { index }) => Some(FrameBase::Local(index)),
                    Some(gimli::Operation::WasmGlobal { index }) => Some(FrameBase::Global(index)),
                    _ => None,
                }
            }
            _ => None,
        })
    }

    fn scope(
        &mut self,
        node: gimli::EntriesTreeNode<EndianSlice<'a, LittleEndian>>,
        index: usize,
        scopes: &mut Vec<Scope>,
    ) -> gimli::Result<()> {
        let depth = scopes[index].depth;

        let mut children = node.children();
        while let Some(child) = children.next()? {
            let entry = child.entry();
            match entry.tag() {
                gimli::DW_TAG_formal_parameter | gimli::DW_TAG_variable => {
                    // clang's own, such as `__vla_expr0`, a variable-length array's length.
                    let artificial = entry.attr_value(gimli::DW_AT_artificial)?;
                    if matches!(artificial, Some(AttributeValue::Flag(true))) {
                        scopes[index].lengths.push(entry.offset());
                        continue;
                    }
                    // Parameters stay first, in order: old-style C can declare
                    // them in another.
                    let line = if entry.tag() == gimli::DW_TAG_variable {
                        Self::number(entry, gimli::DW_AT_decl_line)?.unwrap_or(0)
                    } else {
                        0
                    };
                    scopes[index].variables.extend(self.variable(entry, line)?);
                }
                gimli::DW_TAG_lexical_block => {
                    let ranges = self.ranges(entry)?;
                    scopes.push(Scope {
                        ranges,
                        depth: depth + 1,
                        variables: Vec::new(),
                        lengths: Vec::new(),
                    });
                    let nested = scopes.len() - 1;
                    self.scope(child, nested, scopes)?;
                }
                _ => {}
            }
        }
        // clang puts variable-length arrays after a scope's other variables.
        if !scopes[index].lengths.is_empty() {
            scopes[index]
                .variables
                .sort_by_key(|declared| declared.variable.line);
        }
        Ok(())
    }

    fn variable(&mut self, entry: &Entry, line: u64) -> gimli::Result<Vec<Declared>> {
        let Some(name) = self.string(entry, gimli::DW_AT_name)? else {
            return Ok(Vec::new());
        };
        let locations = self.locations(entry)?;
        if locations.is_empty() {
            return Ok(Vec::new());
        }
        let Some(ty) = self.type_attribute(entry)? else {
            return Ok(Vec::new());
        };
        Ok(locations
            .into_iter()
            .map(|(range, location)| Declared {
                range,
                variable: Variable {
                    line,
                    name: name.clone(),
                    ty,
                    location,
                },
            })
            .collect())
    }

    /// Where a variable lives in memory, with the addresses that holds at, or
    /// None if it always does. A variable-length array has no address until the
    /// program reaches its declaration.
    pub(super) fn locations(
        &self,
        entry: &Entry,
    ) -> gimli::Result<Vec<(Option<Range<u64>>, Location)>> {
        let mut found = Vec::new();
        match entry.attr_value(gimli::DW_AT_location)? {
            Some(AttributeValue::Exprloc(expression)) => {
                found.extend(self.location(expression)?.map(|location| (None, location)));
            }
            Some(value) => {
                let Some(mut list) = self.dwarf.attr_locations(self.unit, value)? else {
                    return Ok(found);
                };
                while let Some(item) = list.next()? {
                    if let Some(location) = self.location(item.data)? {
                        found.push((Some(item.range.begin..item.range.end), location));
                    }
                }
            }
            None => {}
        }
        Ok(found)
    }

    fn location(
        &self,
        expression: Expression<EndianSlice<LittleEndian>>,
    ) -> gimli::Result<Option<Location>> {
        let mut operations = expression.operations(self.unit.encoding());
        let location = match operations.next()? {
            Some(gimli::Operation::FrameOffset { offset }) => Location::Frame(offset),
            Some(gimli::Operation::WasmLocal { index }) => Location::Local(index),
            Some(gimli::Operation::Address { address }) => Location::Address(address),
            _ => return Ok(None),
        };
        // Such as `StackValue`, which makes the local the value, not its address.
        if operations.next()?.is_some() {
            return Ok(None);
        }
        Ok(Some(location))
    }
}
