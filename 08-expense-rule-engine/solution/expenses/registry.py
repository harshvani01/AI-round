from __future__ import annotations

from typing import Any, Callable, Dict, Iterable, List, Mapping, Optional

from .engine import Engine
from .rules import (
    AllOf,
    AnyOf,
    ForbiddenCategory,
    MaxAmount,
    MaxPerCategoryPerTrip,
    MaxTripTotal,
    Not,
    OnWeekend,
    Rule,
    WithSeverity,
)

Factory = Callable[[Mapping[str, Any]], Rule]


class RuleRegistry:
    """Maps the "type" of a rule config to a factory that builds the rule."""

    def __init__(self) -> None:
        self._factories: Dict[str, Factory] = {}

    def register(self, type_name: str, factory: Factory) -> None:
        if type_name in self._factories:
            raise ValueError(f"rule type {type_name!r} is already registered")
        self._factories[type_name] = factory

    def build(self, config: Any) -> Rule:
        if not isinstance(config, Mapping):
            raise ValueError(f"a rule config must be an object, got {config!r}")
        type_name = config.get("type")
        if not isinstance(type_name, str):
            raise ValueError(f"a rule config needs a 'type': {dict(config)!r}")
        factory = self._factories.get(type_name)
        if factory is None:
            known = ", ".join(sorted(self._factories))
            raise ValueError(f"unknown rule type {type_name!r}; known types: {known}")
        rule = factory(config)
        if config.get("severity") is None:
            return rule
        return WithSeverity(rule, config["severity"])


def _require(config: Mapping[str, Any], name: str) -> Any:
    if name not in config:
        raise ValueError(f"rule type {config['type']!r} needs {name!r}")
    return config[name]


def _rule_id(config: Mapping[str, Any]) -> str:
    return config.get("id", config["type"])


def _max_amount(config: Mapping[str, Any]) -> Rule:
    limit = _require(config, "limit")
    return MaxAmount(config.get("category"), limit, rule_id=_rule_id(config))


def _forbidden_category(config: Mapping[str, Any]) -> Rule:
    return ForbiddenCategory(_require(config, "category"), rule_id=_rule_id(config))


def _on_weekend(config: Mapping[str, Any]) -> Rule:
    return OnWeekend(rule_id=_rule_id(config))


def _max_trip_total(config: Mapping[str, Any]) -> Rule:
    return MaxTripTotal(_require(config, "limit"), rule_id=_rule_id(config))


def _max_per_category_per_trip(config: Mapping[str, Any]) -> Rule:
    category, limit = _require(config, "category"), _require(config, "limit")
    return MaxPerCategoryPerTrip(category, limit, rule_id=_rule_id(config))


def default_registry() -> RuleRegistry:
    """A new registry that knows every built-in rule type, ready to be extended."""
    registry = RuleRegistry()

    def children(config: Mapping[str, Any]) -> List[Rule]:
        raw = _require(config, "rules")
        if not isinstance(raw, (list, tuple)):
            raise ValueError(f"'rules' of rule type {config['type']!r} must be a list")
        return [registry.build(item) for item in raw]

    def all_of(config: Mapping[str, Any]) -> Rule:
        return AllOf(*children(config), rule_id=_rule_id(config))

    def any_of(config: Mapping[str, Any]) -> Rule:
        return AnyOf(*children(config), rule_id=_rule_id(config))

    def not_(config: Mapping[str, Any]) -> Rule:
        return Not(registry.build(_require(config, "rule")), rule_id=_rule_id(config))

    registry.register("max_amount", _max_amount)
    registry.register("forbidden_category", _forbidden_category)
    registry.register("on_weekend", _on_weekend)
    registry.register("max_trip_total", _max_trip_total)
    registry.register("max_per_category_per_trip", _max_per_category_per_trip)
    registry.register("all_of", all_of)
    registry.register("any_of", any_of)
    registry.register("not", not_)
    return registry


def build_engine(
    configs: Iterable[Mapping[str, Any]], registry: Optional[RuleRegistry] = None
) -> Engine:
    registry = registry if registry is not None else default_registry()
    return Engine([registry.build(config) for config in configs])
