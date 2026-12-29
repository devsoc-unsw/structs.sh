//! The instrumenter adds calls to `structs.line`, `structs.local`,
//! `structs.enter` and `structs.exit` to the program's functions, and describes
//! their statements, variables and types in a `structs.debug` section. Whether the calls happen
//! in the right places, and the variables read right, is tested by running
//! programs: see client/src/Services/debugger/wasm/recording.*.test.ts.

use structs_instrumenter::instrument;
use wasmparser::{Parser, Payload, Validator};

/// Programs from e2e/programs, and the C files in fixtures/, compiled as the
/// browser compiles them (see fixtures/README.md).
const FIXTURES: [(&str, &[u8]); 7] = [
    ("hello", include_bytes!("fixtures/hello.wasm")),
    ("functions", include_bytes!("fixtures/functions.wasm")),
    ("linked_list", include_bytes!("fixtures/linked_list.wasm")),
    (
        "unused_function",
        include_bytes!("fixtures/unused_function.wasm"),
    ),
    ("by_value", include_bytes!("fixtures/by_value.wasm")),
    (
        "variable_length",
        include_bytes!("fixtures/variable_length.wasm"),
    ),
    ("static_local", include_bytes!("fixtures/static_local.wasm")),
];

/// Calls the instrumenter adds, which every instrumented program imports.
const TRACE_IMPORTS: [&str; 8] = [
    "structs.allocated",
    "structs.enter",
    "structs.exit",
    "structs.freed",
    "structs.line",
    "structs.local",
    "structs.null",
    "structs.reallocated",
];

/// The module's imports ("module.name"), exports and `structs.debug`.
fn read(wasm: &[u8]) -> (Vec<String>, Vec<String>, Option<String>) {
    let mut imports = Vec::new();
    let mut exports = Vec::new();
    let mut debug = None;
    for payload in Parser::new(0).parse_all(wasm) {
        match payload.expect("a readable module") {
            Payload::ImportSection(section) => {
                for import in section.into_imports() {
                    let import = import.expect("a readable import");
                    imports.push(format!("{}.{}", import.module, import.name));
                }
            }
            Payload::ExportSection(section) => {
                for export in section {
                    exports.push(export.expect("a readable export").name.to_string());
                }
            }
            Payload::CustomSection(section) if section.name() == "structs.debug" => {
                debug = Some(String::from_utf8(section.data().to_vec()).unwrap());
            }
            _ => {}
        }
    }
    imports.sort();
    exports.sort();
    (imports, exports, debug)
}

#[test]
fn every_program_comes_out_valid() {
    for (name, wasm) in FIXTURES {
        let output = instrument(wasm)
            .unwrap_or_else(|error| panic!("{name}.wasm: instrument() failed: {error}"));
        Validator::new()
            .validate_all(&output)
            .unwrap_or_else(|error| {
                panic!("{name}.wasm: the instrumented module should be valid wasm, but: {error}")
            });
    }
}

#[test]
fn every_program_gains_the_trace_imports_and_keeps_its_exports() {
    for (name, wasm) in FIXTURES {
        let (imports, exports, _) = read(wasm);
        let (new_imports, new_exports, _) = read(&instrument(wasm).unwrap());

        let mut expected = imports.clone();
        expected.extend(TRACE_IMPORTS.map(String::from));
        expected.sort();
        assert_eq!(
            new_imports, expected,
            "{name}.wasm: imports after instrumenting should be the original ones plus the structs.* trace imports"
        );
        assert_eq!(
            new_exports, exports,
            "{name}.wasm: exports after instrumenting should be unchanged"
        );
    }
}

/// The `structs.debug` section of an instrumented fixture.
fn debug_section(wasm: &[u8]) -> String {
    read(&instrument(wasm).unwrap())
        .2
        .expect("a structs.debug section")
}

#[test]
fn the_programs_functions_are_listed_by_their_c_names() {
    // clang compiles `int main(void)` as `__original_main`; the debug info
    // still calls it `main`.
    let debug = debug_section(FIXTURES[1].1);
    assert!(
        debug.starts_with(r#"{"functions":["square","main"],"#),
        "functions.wasm structs.debug should start by listing the functions square and main; got {debug}"
    );
}

#[test]
fn each_statement_lists_the_variables_in_scope_with_where_they_live() {
    let debug = debug_section(FIXTURES[1].1);

    // square's parameter, then its local, each at an offset from the frame.
    assert!(
        debug.contains(r#"{"line":3,"variables":[{"name":"x","type":0,"offset":12},{"name":"result","type":0,"offset":8}]}"#),
        "functions.wasm structs.debug: square's line 3 should list x at frame offset 12 and result at 8; got {debug}"
    );
    assert!(
        debug.contains(r#"{"kind":"int","name":"int","size":4,"signed":true}"#),
        "functions.wasm structs.debug: type 0 should be a signed 4-byte int; got {debug}"
    );
}

#[test]
fn types_are_named_in_c_syntax() {
    let debug = debug_section(FIXTURES[2].1);

    assert!(
        debug.contains(r#""kind":"pointer","name":"struct node *","size":4,"to":"#),
        "linked_list.wasm structs.debug: should name the 4-byte pointer type struct node *; got {debug}"
    );
    assert!(
        debug.contains(
            r#""kind":"struct","name":"struct node","size":8,"fields":[{"name":"value","type":"#
        ),
        "linked_list.wasm structs.debug: should name the 8-byte struct node, value first; got {debug}"
    );
}

/// The statement in `debug` on `line`, as written: `{"line":<line>,"variables":[...]}`.
fn statement_on_line(debug: &str, line: u32) -> Option<&str> {
    let start = debug.find(&format!(r#"{{"line":{line},"#))?;
    let end = start + debug[start..].find("]}")? + 2;
    Some(&debug[start..end])
}

#[test]
fn code_that_runs_is_not_given_the_name_or_variables_of_a_function_nothing_calls() {
    // fixtures/unused_function.c: never_called (lines 1-24) comes first and
    // nothing calls it, so the linker leaves its code out. twice (25-28) and
    // main (29-32) run.
    let debug = debug_section(FIXTURES[3].1);

    assert!(
        debug.starts_with(r#"{"functions":["twice","main"],"#),
        "unused_function.wasm structs.debug should list the functions that run, twice and main, and not never_called; got {debug}"
    );
    assert!(
        !debug.contains(r#""name":"wrong""#) && !debug.contains(r#""name":"other""#),
        "unused_function.wasm structs.debug: no statement should list never_called's locals wrong or other; got {debug}"
    );
    for (line, names) in [
        (26, [r#""name":"number""#, r#""name":"result""#].as_slice()),
        (27, [r#""name":"number""#, r#""name":"result""#].as_slice()),
        (30, [r#""name":"answer""#].as_slice()),
    ] {
        let statement = statement_on_line(&debug, line);
        assert!(
            statement.is_some_and(|statement| names.iter().all(|name| statement.contains(name))),
            "unused_function.wasm structs.debug: the statement on line {line} should list the variables {names:?}; got {statement:?} in {debug}"
        );
    }
}

#[test]
fn a_struct_passed_by_value_lives_where_a_wasm_local_points() {
    // fixtures/by_value.c. In wasm, value_of(int extra, struct node n) takes
    // extra and n's address, which are its locals 0 and 1.
    let debug = debug_section(FIXTURES[4].1);
    let statement = statement_on_line(&debug, 7);

    assert!(
        statement.is_some_and(|statement| statement
            .contains(r#"{"name":"extra","type":0,"offset":"#)
            && statement.contains(r#","local":1}]}"#)),
        "by_value.wasm structs.debug: the statement on line 7, in value_of, should list extra at an offset from the frame, then n with \"local\":1; got {statement:?} in {debug}"
    );
}

#[test]
fn a_struct_that_is_returned_lives_in_the_frame() {
    // fixtures/by_value.c: compileC has clang build make's `made` there,
    // rather than straight in the caller's memory.
    let debug = debug_section(FIXTURES[4].1);
    let statement = statement_on_line(&debug, 12);

    assert!(
        statement.is_some_and(|statement| statement.contains(r#""name":"made""#)
            && statement.matches(r#""offset":"#).count() == 2),
        "by_value.wasm structs.debug: the statement on line 12, in make, should list value and made, each at an offset from the frame; got {statement:?} in {debug}"
    );
}

#[test]
fn a_variable_length_array_is_listed_once_it_is_set_aside() {
    // fixtures/variable_length.c: line 3 sets aside squares[count], whose
    // address is then in a wasm local.
    let debug = debug_section(FIXTURES[5].1);
    let lists_squares = |line| {
        let statement = statement_on_line(&debug, line)
            .unwrap_or_else(|| panic!("no statement on line {line} in {debug}"));
        let variable = statement.split(r#"{"name":"squares","#).nth(1)?;
        Some(variable.split('}').next()?.contains(r#""local":"#))
    };

    assert_eq!(
        [2, 3, 4, 5, 6].map(lists_squares),
        [None, None, Some(true), Some(true), Some(true)],
        "variable_length.wasm structs.debug: only the statements after line 3 should list squares, with the wasm \"local\" its address is in; got {debug}"
    );
}

#[test]
fn a_variable_length_array_says_where_its_length_is_stored() {
    // fixtures/variable_length.c: clang keeps the length of squares in a
    // variable of its own, __vla_expr0.
    let debug = debug_section(FIXTURES[5].1);

    assert!(
        debug.contains(
            r#"{"kind":"variable-length array","name":"int [__vla_expr0]","of":0,"length":{"variable":"__vla_expr0","offset":"#
        ),
        "variable_length.wasm structs.debug: should have a variable-length array of type 0, int, with the frame offset of its length; got {debug}"
    );
    assert!(
        !debug.contains(r#"{"name":"__vla_expr0""#),
        "variable_length.wasm structs.debug: no statement should list __vla_expr0, which isn't in the program; got {debug}"
    );
}

#[test]
fn a_static_variable_lives_at_a_fixed_address() {
    // fixtures/static_local.c: next's total comes after its parameter, by.
    let debug = debug_section(FIXTURES[6].1);
    let statement = statement_on_line(&debug, 4);
    let variables: Option<Vec<&str>> = statement.map(|s| s.split(r#"{"name":"#).skip(1).collect());

    assert!(
        matches!(variables.as_deref(), Some([by, total])
            if by.starts_with(r#""by","type":0,"offset":"#)
                && total.starts_with(r#""total","type":0,"address":"#)),
        "static_local.wasm structs.debug: the statement on line 4, in next, should list by at an offset from the frame, then total at an address; got {statement:?} in {debug}"
    );
}

#[test]
fn a_program_without_debug_info_is_left_alone() {
    let mut module = walrus::Module::default();
    let mut start = walrus::FunctionBuilder::new(&mut module.types, &[], &[]);
    start.func_body().i32_const(0).drop();
    let start = start.finish(vec![], &mut module.funcs);
    module.exports.add("_start", start);
    let wasm = module.emit_wasm();

    let (imports, _, debug) = read(&instrument(&wasm).unwrap());

    assert!(
        imports.is_empty(),
        "a module with no debug info: imports after instrumenting should be none; got {imports:?}"
    );
    assert_eq!(
        debug, None,
        "a module with no debug info: should get no structs.debug section"
    );
}

#[test]
fn bytes_that_are_not_wasm_are_an_error() {
    let error = instrument(b"int main(void) { return 0; }")
        .expect_err("instrument(C source text as bytes) should fail");
    assert!(
        !error.is_empty(),
        "instrument(C source text as bytes): the error should say why"
    );
}
