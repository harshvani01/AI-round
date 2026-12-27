import threading
import unittest

from deskagent.tools import Tool
from helpers import AgentTestCase, Lookup, answers, asks, call, outline, request, start

PATIENCE = 2.0  # seconds a call waits for another one before it gives up


class ParallelCallTests(AgentTestCase):
    def setUp(self):
        self.caller = threading.current_thread()
        self.threads_before = set(threading.enumerate())

    def is_alone(self):
        """True if no other call can start before this one returns, so waiting for one is pointless."""
        no_workers = set(threading.enumerate()) <= self.threads_before
        return no_workers and threading.current_thread() is self.caller

    def test_all_calls_of_one_reply_run_at_the_same_time(self):
        meeting = threading.Barrier(3)

        def meet(key):
            if self.is_alone():
                return "ran alone"
            try:
                meeting.wait(timeout=PATIENCE)
            except threading.BrokenBarrierError:
                return "waited in vain"
            return "met the others"

        three = [call(f"c{n}", "lookup", key=key) for n, key in enumerate("abc", start=1)]
        agent, model = start([asks(*three), answers("Done.")], [Lookup(meet).tool()])
        agent.run("Look up a, b and c.")
        self.expect(
            "last message of request 2",
            outline(request(model, 2)[-1:]),
            ["user: c1=met the others c2=met the others c3=met the others"],
        )

    def test_results_keep_the_order_of_the_calls_when_the_second_finishes_first(self):
        second_is_done = threading.Event()

        def find(key):
            if key == "second":
                second_is_done.set()
            elif not self.is_alone():
                second_is_done.wait(timeout=PATIENCE)
            return f"the {key} value"

        first, second = call("c1", "lookup", key="first"), call("c2", "lookup", key="second")
        agent, model = start([asks(first, second), answers("Done.")], [Lookup(find).tool()])
        agent.run("Look up both.")
        self.expect(
            "last message of request 2",
            outline(request(model, 2)[-1:]),
            ["user: c1=the first value c2=the second value"],
        )

    def run_with_approver(self, *calls):
        """Run ``calls`` in one reply and say yes to all.  Returns the events and the asking threads."""
        events, threads = [], []

        def approve(tool_use):
            events.append(f"ask {tool_use.id}")
            threads.append(threading.current_thread().name)
            return True

        def handle(name):
            events.append(f"run {name}")
            return "ok"

        tools = [
            Tool("look", "Harmless.", {"name": str}, handle),
            Tool("change", "Risky.", {"name": str}, handle, needs_approval=True),
        ]
        agent, _ = start([asks(*calls), answers("Done.")], tools, approve=approve)
        agent.run("Please do all of it.")
        return events, threads

    def test_nothing_starts_before_the_last_approval(self):
        events, _ = self.run_with_approver(
            call("c1", "look", name="c1"), call("c2", "change", name="c2"), call("c3", "change", name="c3")
        )
        self.expect("first two events", events[:2], ["ask c2", "ask c3"])
        self.expect("events after that, sorted", sorted(events[2:]), ["run c1", "run c2", "run c3"])

    def test_approvals_are_asked_on_the_thread_that_called_run(self):
        _, threads = self.run_with_approver(call("c1", "change", name="c1"), call("c2", "change", name="c2"))
        self.expect("threads that asked", threads, [self.caller.name] * 2)


if __name__ == "__main__":
    unittest.main()
