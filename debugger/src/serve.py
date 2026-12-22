import logging
from asyncio import gather
from logging import error, info

from aiofiles.tempfile import NamedTemporaryFile as tempFile
from tempfile import TemporaryDirectory
from socketio import ASGIApp, AsyncServer
from uvicorn import run

from debugger import CompileError, Debugger, c_compile, mi

logging.basicConfig(level=logging.INFO)
server = AsyncServer(async_mode="asgi", cors_allowed_origins="*")


class User:
    async def init(self, src_code: str):
        # create temporary isolated directory for the session.
        self.temp_dir = TemporaryDirectory(prefix="debugger-", dir="/var/lib/nsjail-work")
        try:
            self.workspace = self.temp_dir.name
            s = await tempFile(suffix=".c", delete=False, dir=self.workspace)
            await s.write(src_code.encode())
            await s.close()
            self.src = s.name

            e = await tempFile(delete=False, dir=self.workspace)
            await e.close()
            self.exe = e.name

            await c_compile(self.src, self.exe)

            self.dbg = Debugger()
            await self.dbg.init(self.exe)

            # Legacy
            self.seen = set()

        except BaseException:
            try:
                if hasattr(self, "dbg"):
                    await self.dbg.deinit()
            finally:
                self.temp_dir.cleanup()
            raise

    async def deinit(self):
        try:
            await self.dbg.deinit()
        finally:
            self.temp_dir.cleanup()

user = dict[str, User]()


@server.event
async def connect(sid: str, environ: dict) -> None:
    info(f"[{sid}] connected from serve.py")


@server.event
async def disconnect(sid: str) -> None:
    if sid in user:
        await user[sid].deinit()
        del user[sid]

    info(f"[{sid}] disconnected from serve.py")


@server.event
async def echo(sid: str, data: any) -> None:
    info(f"[{sid}] echo '{data}'")
    await server.emit("echo", data=data, to=sid)


@server.event
async def mainDebug(sid: str, code: str) -> None:
    if sid in user:
        await user[sid].deinit()
        del user[sid]

    user[sid] = User()
    try:
        await user[sid].init(code)
    except CompileError as e:
        del user[sid]
        info(f"[{sid}] compile error")
        await server.emit("compileError", e.stderr, to=sid)
        return
    except BaseException:
        del user[sid]
        raise

    dbg = user[sid].dbg

    @dbg.on_exec_async
    async def _(ea: mi.ExecAsync):
        if ea.kind != "stopped":
            return

        match ea.output["reason"]:
            case "exited-normally":
                status = 0
            case "exited":
                status = ea.output["exit-code"]
            case _:
                return

        info(f"[{sid}] inferior exit({status})")
        await server.emit("__iexit__", f"{status}", to=sid)

    await gather(*[dbg.breakpoint(f) for f in await dbg.functions()])
    await dbg.run()

    info(f"[{sid}] compile code")
    await server.emit(
        "mainDebug", "Finished mainDebug event on server", to=sid
    )


@server.event
async def executeNext(sid: str) -> None:
    assert sid in user
    dbg = user[sid].dbg

    await dbg.next()
    info(f"[{sid}] run 'executeNext'")
    await server.emit(
        "executeNext", "Finished executeNext event on server-side", to=sid
    )

    if not await dbg.frames():
        await dbg.finish()
        return

    legacy_types, legacy_mem = await dbg.legacy_trace()
    for kind in legacy_types:
        if kind["typeName"] in user[sid].seen:
            continue
        user[sid].seen.add(kind["typeName"])
        await server.emit(
            "sendTypeDeclaration",
            kind,
            to=sid,
        )
    await server.emit("sendBackendStateToUser", legacy_mem, to=sid)


@server.event
async def send_inf(sid: str) -> None:
    error("event 'send_stdin' not implemented")


@server.event
async def send_inf_eof(sid: str) -> None:
    assert sid in user
    dbg = user[sid].dbg

    await dbg.inf_send("\x04")
    info(f"[{sid}] inf send EOF")


app = ASGIApp(server, socketio_path="/dapi")

if __name__ == "__main__":
    host = "0.0.0.0"
    port = 8000

    info(r" /\_/\ ")
    info(r"( ^.^ )")
    info(r" > ^ < ")
    info(rf"Server is available at [http://localhost:{port}/]")

    run("__main__:app", port=port, host=host, log_level="error")

    info(r"See you again! (˵ •̀ ᴗ - ˵ ) ✧")
