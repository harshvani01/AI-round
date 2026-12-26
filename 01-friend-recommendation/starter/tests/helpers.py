"""Shared builders and a brute-force reference implementation for the tests."""
from __future__ import annotations

import random
from collections import defaultdict
from typing import Dict, Iterable, List, NamedTuple, Set, Tuple

from social.graph import SocialGraph

Edge = Tuple[str, str]


def make_graph(
    edges: Iterable[Edge] = (),
    blocks: Iterable[Edge] = (),
    users: Iterable[str] = (),
) -> SocialGraph:
    """Build a graph.  Every friendship is added exactly once, in the order given."""
    edges = list(edges)
    blocks = list(blocks)
    names = set(users)
    for a, b in edges + blocks:
        names.update((a, b))
    graph = SocialGraph()
    for name in sorted(names):
        graph.add_user(name)
    for a, b in edges:
        graph.add_friendship(a, b)
    for blocker, blocked in blocks:
        graph.block(blocker, blocked)
    return graph


def adjacency(edges: Iterable[Edge], users: Iterable[str] = ()) -> Dict[str, Set[str]]:
    """Plain symmetric adjacency dict, built independently of SocialGraph."""
    adj: Dict[str, Set[str]] = defaultdict(set)
    for name in users:
        adj[name]
    for a, b in edges:
        adj[a].add(b)
        adj[b].add(a)
    return adj


def reference_recommend(
    adj: Dict[str, Set[str]], blocks: Set[Edge], user: str, k: int
) -> List[Tuple[str, int, Tuple[str, ...]]]:
    """Obviously-correct (and slow-ish) recommender used as the oracle."""
    friends = adj[user]
    shared: Dict[str, Set[str]] = defaultdict(set)
    for friend in friends:
        for candidate in adj[friend]:
            if candidate == user or candidate in friends:
                continue
            if (user, candidate) in blocks or (candidate, user) in blocks:
                continue
            shared[candidate].add(friend)
    ranked = sorted(shared.items(), key=lambda item: (-len(item[1]), item[0]))
    return [(c, len(m), tuple(sorted(m))) for c, m in ranked[:k]]


def as_tuples(suggestions) -> List[Tuple[str, int, Tuple[str, ...]]]:
    return [(s.user_id, s.mutual_count, tuple(s.mutual_friends)) for s in suggestions]


def random_world(seed: int, n_users: int = 30, n_edges: int = 70, n_blocks: int = 6):
    """Small seeded random graph: returns (edges, blocks, users)."""
    rng = random.Random(seed)
    users = [f"u{i:02d}" for i in range(n_users)]
    edges = []
    for _ in range(n_edges):
        a, b = rng.sample(users, 2)
        edges.append((a, b))
    blocks = [tuple(rng.sample(users, 2)) for _ in range(n_blocks)]
    return edges, blocks, users


class LargeWorld(NamedTuple):
    graph: SocialGraph
    adj: Dict[str, Set[str]]
    blocks: Set[Edge]


def build_large_world(
    seed: int = 2024,
    n_users: int = 30_000,
    edges_per_user: int = 6,
    hubs: int = 3,
    hub_degree: int = 2_500,
    n_blocks: int = 500,
) -> LargeWorld:
    """30k users with ~12 friends each, plus a few 'celebrity' hubs with 2,500 friends."""
    rng = random.Random(seed)
    names = [f"u{i:05d}" for i in range(n_users)]
    edges: List[Edge] = []
    for i, name in enumerate(names):
        for j in rng.sample(range(n_users), edges_per_user):
            if j != i:
                edges.append((name, names[j]))
    for h in range(hubs):
        hub = f"hub{h + 1}"
        for j in rng.sample(range(n_users), hub_degree):
            edges.append((hub, names[j]))
    blocks: Set[Edge] = set()
    while len(blocks) < n_blocks:
        a, b = rng.sample(names, 2)
        blocks.add((a, b))
    graph = make_graph(edges, sorted(blocks))
    return LargeWorld(graph, adjacency(edges), blocks)
