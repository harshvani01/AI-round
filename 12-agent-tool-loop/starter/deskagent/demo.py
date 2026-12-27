"""A scripted conversation to look at: ``python -m deskagent.demo``."""
from __future__ import annotations

from .agent import Agent
from .fake_model import ScriptedModel
from .messages import Block, ModelReply, Text, ToolUse, Usage
from .shop import sample_shop

SCRIPT = [
    ModelReply([ToolUse("c1", "find_orders", {"email": "ana@example.com"})], "tool_use", Usage(210, 30)),
    ModelReply(
        [
            Text("Two orders. Let me look at both parcels."),
            ToolUse("c2", "get_shipment", {"order_id": "A-17"}),
            ToolUse("c3", "get_shipment", {"order_id": "A-18"}),
        ],
        "tool_use",
        Usage(290, 60),
    ),
    ModelReply(
        [Text("The mugs came on 24 February, the teapot is due on 2 March.")], "end_turn", Usage(380, 25)
    ),
]


def describe(block: Block) -> str:
    if isinstance(block, Text):
        return block.text
    if isinstance(block, ToolUse):
        return f"call {block.id}: {block.name} {block.input}"
    return f"{'error' if block.is_error else 'result'} {block.tool_use_id}: {block.content}"


def main() -> None:
    agent = Agent(ScriptedModel(SCRIPT), sample_shop().tools(), "You are the support desk of a small shop.")
    result = agent.run("Hi, this is ana@example.com. Where are my parcels?")
    for message in result.messages:
        for block in message.content:
            print(f"{message.role:>9} | {describe(block)}")
    print(f"{result.stop} after {result.turns} model calls, {result.input_tokens} input tokens")


if __name__ == "__main__":
    main()
