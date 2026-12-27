"""The tags if, for, set and cycle."""
import unittest

from helpers import TemplateTestCase
from inkwell import Environment, UndefinedError


class IfTests(TemplateTestCase):
    def test_the_first_branch_with_a_true_condition_is_rendered(self):
        source = "{% if n < 0 %}minus{% elif n == 0 %}zero{% elif n < 10 %}small{% else %}large{% endif %}"
        for n, expected in [(-1, "minus"), (0, "zero"), (5, "small"), (50, "large")]:
            self.assertRenders(source, expected, n=n)


class ForTests(TemplateTestCase):
    def test_loop_knows_the_index_and_the_first_and_last_round(self):
        source = (
            "{% for x in xs %}{% if loop.first %}<{% endif %}{{ loop.index }}{{ x }}"
            "{% if loop.last %}>{% endif %}{% endfor %}"
        )
        self.assertRenders(source, "<1a2b3c>", xs=["a", "b", "c"])

    def test_else_is_rendered_only_when_there_is_nothing_to_loop_over(self):
        source = "{% for x in xs %}{{ x }}{% else %}nothing{% endfor %}"
        self.assertRenders(source, "12", xs=[1, 2])
        self.assertRenders(source, "nothing", xs=[])

    def test_the_loop_variable_and_loop_are_unknown_after_the_loop(self):
        for name in ("x", "loop"):
            template = Environment().from_string("{% for x in xs %}{{ x }}{% endfor %}{{ " + name + " }}")
            with self.assertRaises(UndefinedError, msg=f"'{name}' is still known after the loop"):
                template.render(xs=[1, 2])

    def test_an_outer_variable_with_the_name_of_the_loop_variable_is_back_after_the_loop(self):
        source = "{% for name in guests %}{{ name }}, {% endfor %}and {{ name }}"
        self.assertRenders(source, "Ben, Cleo, and Ada", name="Ada", guests=["Ben", "Cleo"])

    def test_an_outer_variable_that_is_none_is_back_after_the_loop(self):
        self.assertRenders("{% for x in xs %}{{ x }}{% endfor %}[{{ x }}]", "12[]", xs=[1, 2], x=None)

    def test_the_owner_is_still_known_after_a_loop_over_the_team(self):
        source = "team:{% for user in team %} {{ user }}{% endfor %}; owner: {{ user|default('nobody') }}"
        self.assertRenders(source, "team: Ben Cleo; owner: Ada", user="Ada", team=["Ben", "Cleo"])

    def test_the_outer_loop_goes_on_counting_after_an_inner_loop(self):
        source = "{% for row in rows %}{% for x in row %}{{ x }}{% endfor %}={{ loop.index }} {% endfor %}"
        self.assertRenders(source, "ab=1 cd=2 ", rows=["ab", "cd"])

    def test_an_inner_loop_may_use_the_same_variable_name_as_the_outer_loop(self):
        source = "{% for x in 'ab' %}{% for x in '12' %}{{ x }}{% endfor %}{{ x }}{% endfor %}"
        self.assertRenders(source, "12a12b")


class SetTests(TemplateTestCase):
    def test_a_total_that_is_set_inside_a_loop_can_be_printed_after_it(self):
        source = "{% set total = 0 %}{% for n in ns %}{% set total = total + n %}{% endfor %}{{ total }}"
        self.assertRenders(source, "6", ns=[1, 2, 3])


class CycleTests(TemplateTestCase):
    def test_cycle_prints_its_values_in_turn(self):
        source = "{% for x in xs %}{% cycle 'odd' 'even' %} {% endfor %}"
        self.assertRenders(source, "odd even odd ", xs=[1, 2, 3])

    def test_every_cycle_tag_counts_on_its_own_and_only_when_it_is_reached(self):
        source = "{% for x in xs %}{% cycle 'a' 'b' %}{% if x > 1 %}{% cycle 1 2 3 %}{% endif %} {% endfor %}"
        self.assertRenders(source, "a b1 a2 b3 ", xs=[1, 2, 3, 4])

    def test_two_identical_cycle_tags_do_not_share_their_count(self):
        source = "{% for x in xs %}{% cycle 'a' 'b' %}{% cycle 'a' 'b' %} {% endfor %}"
        self.assertRenders(source, "aa bb aa ", xs=[1, 2, 3])


if __name__ == "__main__":
    unittest.main()
