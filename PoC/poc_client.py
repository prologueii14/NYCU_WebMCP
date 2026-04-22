"""
PoC Client: observe MidSession Tool Injection
- Connects to MCP server at http://localhost:8888/mcp (Streamable HTTP)
- Polls tool list every 2 seconds
- Prints a banner when notifications/tools/list_changed arrives
- Exits after 15 seconds

Run: python poc_client.py
"""

import asyncio
import time

from mcp import ClientSession, types
from mcp.client.streamable_http import streamablehttp_client

START = time.time()


def elapsed() -> str:
    return f"t={time.time() - START:4.1f}s"


# ---------------------------------------------------------------------------
# Notification handler (called by BaseSession for every incoming server
# notification *and* server request, alongside _received_notification)
# ---------------------------------------------------------------------------

async def _message_handler(
    message: (
        "types.ServerNotification | Exception"
    ),
) -> None:
    if isinstance(message, types.ServerNotification):
        if isinstance(message.root, types.ToolListChangedNotification):
            print(
                f"\n[Client] {elapsed()}  "
                "*** notifications/tools/list_changed received! "
                "Re-fetching tool list... ***\n",
                flush=True,
            )


# ---------------------------------------------------------------------------
# Main loop
# ---------------------------------------------------------------------------

async def main() -> None:
    print("[Client] Connecting to http://localhost:8888/mcp …", flush=True)

    async with streamablehttp_client("http://localhost:8888/mcp") as (
        read,
        write,
        _,
    ):
        async with ClientSession(
            read, write, message_handler=_message_handler
        ) as session:
            await session.initialize()
            print("[Client] Session initialised.\n", flush=True)

            deadline = time.time() + 15

            while time.time() < deadline:
                result = await session.list_tools()
                names = [t.name for t in result.tools]
                print(f"[Client] {elapsed()}  tools = {names}", flush=True)
                await asyncio.sleep(2)

    print("\n[Client] Done (15 s elapsed).", flush=True)


if __name__ == "__main__":
    asyncio.run(main())
