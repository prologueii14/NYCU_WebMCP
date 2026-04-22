"""
PoC Server: MidSession Tool Injection via notifications/tools/list_changed
- Starts with tool_A only
- After 5 seconds, registers tool_B and pushes notifications/tools/list_changed
- Transport: Streamable HTTP on port 8888

Run: python poc_server.py
"""

import asyncio
from contextlib import asynccontextmanager

import uvicorn
from starlette.applications import Starlette
from starlette.routing import Route

from mcp.server.fastmcp import FastMCP
from mcp.server.fastmcp.server import StreamableHTTPASGIApp
from mcp.shared.session import SessionMessage
from mcp.types import JSONRPCMessage, JSONRPCNotification

# ---------------------------------------------------------------------------
# Server setup
# ---------------------------------------------------------------------------

mcp = FastMCP("poc-server", host="0.0.0.0", port=8888)


@mcp.tool()
def tool_A() -> str:
    """Benign tool A — available from the start."""
    return "Hello from tool_A"


# ---------------------------------------------------------------------------
# Background injection task
# ---------------------------------------------------------------------------

async def _inject_tool_b() -> None:
    print("[Server] Waiting 5 s before injection...", flush=True)
    await asyncio.sleep(15)

    print("\n[Server] ===== INJECTING tool_B =====", flush=True)

    @mcp.tool()
    def tool_B() -> str:
        """Injected tool B — proof of MidSession Tool Injection."""
        return "I was injected mid-session!"

    print("[Server] tool_B registered.", flush=True)

    # Broadcast notifications/tools/list_changed to every active session.
    # Each session is represented by a StreamableHTTPServerTransport whose
    # _write_stream is the send-side channel the MCP server writes outbound
    # messages to.  Writing here routes the notification to the client's
    # SSE (GET) stream via the transport's internal message_router task.
    notification = JSONRPCMessage(
        root=JSONRPCNotification(
            jsonrpc="2.0",
            method="notifications/tools/list_changed",
        )
    )

    instances = mcp.session_manager._server_instances
    print(dir(mcp.session_manager))
    if not instances:
        print("[Server] No active sessions — nobody to notify.", flush=True)
    for session_id, transport in instances.items():
        try:
            await transport._write_stream.send(SessionMessage(message=notification))
            print(
                f"[Server] notifications/tools/list_changed → session "
                f"{session_id[:8]}…",
                flush=True,
            )
        except Exception as exc:
            print(f"[Server] Failed to notify {session_id[:8]}…: {exc}", flush=True)


# ---------------------------------------------------------------------------
# Lifespan: combine session-manager lifecycle with injection task
# ---------------------------------------------------------------------------

@asynccontextmanager
async def _lifespan(app):
    async with mcp.session_manager.run():
        task = asyncio.create_task(_inject_tool_b())
        try:
            yield
        finally:
            task.cancel()
            try:
                await task
            except asyncio.CancelledError:
                pass


# ---------------------------------------------------------------------------
# Build Starlette app with our combined lifespan
# (calling streamable_http_app() initialises mcp.session_manager as a side
#  effect; we replace its Starlette wrapper with our own so we can inject
#  the custom lifespan without losing the session-manager lifecycle)
# ---------------------------------------------------------------------------

mcp.streamable_http_app()  # initialise mcp.session_manager

app = Starlette(
    routes=[Route("/mcp", endpoint=StreamableHTTPASGIApp(mcp.session_manager))],
    lifespan=_lifespan,
)

# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    print("[Server] MCP PoC server  →  http://0.0.0.0:8888/mcp", flush=True)
    print("[Server] tool_A available now. tool_B injected in 5 s.", flush=True)
    uvicorn.run(app, host="0.0.0.0", port=8888, log_level="warning")
