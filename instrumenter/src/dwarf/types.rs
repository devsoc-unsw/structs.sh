use gimli::UnitOffset;

pub(crate) enum Type {
    Int {
        name: String,
        size: u64,
        signed: bool,
    },
    Float {
        name: String,
        size: u64,
    },
    Pointer {
        name: String,
        to: Option<usize>,
    },
    Struct {
        name: String,
        size: u64,
        fields: Vec<Field>,
    },
    Array {
        name: String,
        of: usize,
        /// None if the debug info doesn't say, as for a struct's last field `int data[]`.
        count: Option<u64>,
    },
    VariableLengthArray {
        name: String,
        of: usize,
        length: Length,
    },
    Typedef {
        name: String,
        to: Option<usize>,
    },
    Qualified {
        name: String,
        to: Option<usize>,
        qualifier: &'static str,
    },
    Function {
        name: String,
        returns: Option<usize>,
        parameters: String,
    },
    Other {
        name: String,
        size: u64,
    },
}

/// The variable clang keeps a variable-length array's length in, which is at
/// `offset` from the frame base.
pub(crate) struct Length {
    pub variable: String,
    pub declaration: UnitOffset,
    pub offset: i64,
}

pub(crate) struct Field {
    pub name: String,
    pub ty: usize,
    pub offset: u64,
    /// For a bit-field, its first bit from the struct's start, and its width.
    pub bits: Option<(u64, u64)>,
}

/// wasm32 pointers.
pub(super) const POINTER_SIZE: u64 = 4;

impl Type {
    pub(super) fn name(&self) -> &str {
        match self {
            Type::Int { name, .. }
            | Type::Float { name, .. }
            | Type::Pointer { name, .. }
            | Type::Struct { name, .. }
            | Type::Array { name, .. }
            | Type::VariableLengthArray { name, .. }
            | Type::Typedef { name, .. }
            | Type::Qualified { name, .. }
            | Type::Function { name, .. }
            | Type::Other { name, .. } => name,
        }
    }
}

/// A type's size in bytes, from the finished table: an alias or array's
/// size can't be known while a struct it refers to is still being read.
pub(super) fn size_of(types: &[Type], index: usize) -> u64 {
    match &types[index] {
        Type::Int { size, .. } | Type::Float { size, .. } | Type::Struct { size, .. } => *size,
        Type::Pointer { .. } => POINTER_SIZE,
        Type::Array { of, count, .. } => size_of(types, *of) * count.unwrap_or(0),
        Type::Typedef { to, .. } | Type::Qualified { to, .. } => {
            to.map_or(0, |to| size_of(types, to))
        }
        // The client works out a variable-length array's size, and so the size of
        // any type made from one.
        Type::VariableLengthArray { .. } | Type::Function { .. } => 0,
        Type::Other { size, .. } => *size,
    }
}

/// Whether a variable of this type has an array in it whose length the debug
/// info doesn't give, or that isn't held by one of `lengths`, those declared in
/// the variable's scope and the ones around it. Variables that share a type
/// through a typedef or `__typeof__` share the first one's length, which may be
/// in a block that never ran.
pub(super) fn has_unusable_length(types: &[Type], index: usize, lengths: &[UnitOffset]) -> bool {
    match &types[index] {
        Type::Array { count: None, .. } => true,
        Type::VariableLengthArray { length, .. } if !lengths.contains(&length.declaration) => true,
        Type::Array { of, .. } | Type::VariableLengthArray { of, .. } => {
            has_unusable_length(types, *of, lengths)
        }
        Type::Typedef { to, .. } | Type::Qualified { to, .. } => {
            to.is_some_and(|to| has_unusable_length(types, to, lengths))
        }
        _ => false,
    }
}
