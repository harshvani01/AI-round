"""What {{ }} prints: HTML escaping and filters."""
import unittest

from helpers import TemplateTestCase
from inkwell import Environment


class EscapingTests(TemplateTestCase):
    def test_html_in_a_variable_is_escaped_and_html_in_the_template_is_not(self):
        self.assertRenders("<b>{{ name }}</b>", "<b>&lt;i&gt;Ada &amp; Ben&lt;/i&gt;</b>", name="<i>Ada & Ben</i>")

    def test_the_safe_filter_prints_html_as_it_is(self):
        self.assertRenders("{{ badge|safe }}", "<b>new</b>", badge="<b>new</b>")

    def test_escaping_can_be_switched_off_for_plain_text(self):
        template = Environment(autoescape=False).from_string("{{ name }}")
        self.assertText(template.render(name="Fish & Chips"), "Fish & Chips")


class FilterTests(TemplateTestCase):
    def test_filters_run_from_left_to_right_and_before_operators(self):
        self.assertRenders("{{ 'Dear ' + name|trim|upper }}", "Dear ADA", name="  ada ")

    def test_none_prints_nothing_and_default_stands_in_for_it_and_for_a_missing_variable(self):
        self.assertRenders("[{{ note }}] [{{ note|default('-') }}]", "[] [-]", note=None)
        self.assertRenders("Hi {{ nick|default('you') }}", "Hi you")

    def test_default_keeps_zero_and_empty_text(self):
        self.assertRenders("{{ stock|default(5) }}[{{ note|default('-') }}]", "0[]", stock=0, note="")

    def test_join_length_and_money_describe_lists_and_amounts(self):
        source = "{{ tags|join(', ') }} ({{ tags|length }}) {{ price|money }}"
        self.assertRenders(source, "red, blue (2) 1,234.50", tags=["red", "blue"], price=123450)

    def test_an_environment_can_bring_its_own_filters(self):
        env = Environment(filters={"shout": lambda text, mark="!": text + mark})
        self.assertText(env.from_string("{{ 'hey'|shout }} {{ 'hey'|shout('?') }}").render(), "hey! hey?")


if __name__ == "__main__":
    unittest.main()
