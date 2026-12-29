use std::fmt::Write;

use super::types::{POINTER_SIZE, Type, size_of};
use super::{DebugInfo, Location};

pub(crate) fn debug_section_json(function_names: &[String], info: &DebugInfo) -> String {
    let mut out = String::from("{\"functions\":[");
    for (index, name) in function_names.iter().enumerate() {
        if index > 0 {
            out.push(',');
        }
        out.push_str(&json_string(name));
    }
    out.push_str("],\"statements\":[");
    for (index, statement) in info.statements.iter().enumerate() {
        if index > 0 {
            out.push(',');
        }
        let _ = write!(out, "{{\"line\":{},\"variables\":[", statement.line);
        for (index, variable) in statement.variables.iter().enumerate() {
            if index > 0 {
                out.push(',');
            }
            let location = match variable.location {
                Location::Frame(offset) => format!("\"offset\":{offset}"),
                Location::Local(index) => format!("\"local\":{index}"),
                Location::Address(address) => format!("\"address\":{address}"),
            };
            let _ = write!(
                out,
                "{{\"name\":{},\"type\":{},{location}}}",
                json_string(&variable.name),
                variable.ty
            );
        }
        out.push_str("]}");
    }
    out.push_str("],\"types\":[");
    for index in 0..info.types.len() {
        if index > 0 {
            out.push(',');
        }
        out.push_str(&type_json(&info.types, index));
    }
    out.push_str("]}");
    out
}

fn optional(index: Option<usize>) -> String {
    index.map_or_else(|| "null".to_string(), |index| index.to_string())
}

fn type_json(types: &[Type], index: usize) -> String {
    let ty = &types[index];
    let name = json_string(ty.name());
    match ty {
        Type::Int { size, signed, .. } => {
            format!("{{\"kind\":\"int\",\"name\":{name},\"size\":{size},\"signed\":{signed}}}")
        }
        Type::Float { size, .. } => {
            format!("{{\"kind\":\"float\",\"name\":{name},\"size\":{size}}}")
        }
        Type::Pointer { to, .. } => format!(
            "{{\"kind\":\"pointer\",\"name\":{name},\"size\":{POINTER_SIZE},\"to\":{}}}",
            optional(*to)
        ),
        Type::Struct { size, fields, .. } => {
            let fields: Vec<String> = fields
                .iter()
                .map(|field| {
                    let bits = field.bits.map_or_else(String::new, |(first, width)| {
                        format!(",\"bitOffset\":{first},\"bitSize\":{width}")
                    });
                    format!(
                        "{{\"name\":{},\"type\":{},\"offset\":{}{bits}}}",
                        json_string(&field.name),
                        field.ty,
                        field.offset
                    )
                })
                .collect();
            format!(
                "{{\"kind\":\"struct\",\"name\":{name},\"size\":{size},\"fields\":[{}]}}",
                fields.join(",")
            )
        }
        Type::Array { of, count, .. } => {
            let size = size_of(types, index);
            let count = count.unwrap_or(0);
            format!(
                "{{\"kind\":\"array\",\"name\":{name},\"size\":{size},\"of\":{of},\"count\":{count}}}"
            )
        }
        Type::VariableLengthArray { of, length, .. } => format!(
            "{{\"kind\":\"variable-length array\",\"name\":{name},\"of\":{of},\"length\":{{\"variable\":{},\"offset\":{}}}}}",
            json_string(&length.variable),
            length.offset
        ),
        Type::Typedef { to, .. } => alias_json("typedef", &name, size_of(types, index), *to),
        Type::Qualified { to, .. } => alias_json("qualified", &name, size_of(types, index), *to),
        Type::Function { .. } | Type::Other { .. } => {
            let size = size_of(types, index);
            format!("{{\"kind\":\"other\",\"name\":{name},\"size\":{size}}}")
        }
    }
}

fn alias_json(kind: &str, name: &str, size: u64, to: Option<usize>) -> String {
    format!(
        "{{\"kind\":\"{kind}\",\"name\":{name},\"size\":{size},\"to\":{}}}",
        optional(to)
    )
}

pub(crate) fn json_string(string: &str) -> String {
    let mut out = String::from("\"");
    for character in string.chars() {
        match character {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            c if c.is_control() => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
    out
}
