"""Errors name the template and the line on which the failing output or tag starts."""
import unittest

from helpers import TemplateTestCase, lines
from inkwell import DictLoader, Environment, TemplateError, TemplateSyntaxError, UndefinedError


class ErrorPositionTests(TemplateTestCase):
    def test_an_unknown_variable_is_reported_with_template_and_line(self):
        source = lines(
            "<h1>{{ title }}</h1>",
            "<p>{{ subtitle }}</p>",
        )
        error = self.assertErrorAt("page.html:2", source, title="Status")
        self.assertIsInstance(error, UndefinedError)
        self.assertIn("subtitle", str(error))

    def test_an_error_below_a_tag_that_spans_two_lines_is_reported_at_its_own_line(self):
        source = lines(
            "{% if title",
            "   and visible %}",
            "<h1>{{ title }}</h1>",
            "{% endif %}",
            "<p>{{ subtitle }}</p>",
        )
        self.assertErrorAt("page.html:5", source, title="Status", visible=True)

    def test_an_error_below_a_raw_block_is_reported_at_its_own_line(self):
        source = lines(
            "{% raw %}",
            "  {{ printed as it is }}",
            "{% endraw %}",
            "<p>{{ subtitle }}</p>",
        )
        self.assertErrorAt("page.html:4", source)

    def test_an_error_below_a_comment_is_reported_at_its_own_line(self):
        source = lines(
            "{#",
            "  Status page.",
            "  Owner: web team",
            "#}",
            "<h1>{{ title }}</h1>",
            "<p>{{ subtitle }}</p>",
        )
        self.assertErrorAt("page.html:6", source, title="Status")

    def test_an_error_below_blank_lines_that_a_dash_removes_is_reported_at_its_own_line(self):
        source = lines(
            "{% set title = 'Status' -%}",
            "",
            "",
            "<h1>{{ title }}</h1>",
            "<p>{{ subtitle }}</p>",
        )
        self.assertErrorAt("page.html:5", source)

    def test_a_block_without_end_tag_is_reported_at_its_opening_tag(self):
        source = lines(
            "{# Shown on every page,",
            "   for signed-in users only. #}",
            "<nav>",
            "{% if user %}",
            "  <a href='/me'>{{ user }}</a>",
            "</nav>",
        )
        error = self.assertErrorAt("page.html:4", source, user="Ada")
        self.assertIsInstance(error, TemplateSyntaxError)

    def test_an_error_in_an_included_template_names_that_template_and_its_line(self):
        templates = {
            "page.html": "<table>{% include 'row.html' %}</table>",
            "row.html": lines(
                "{#",
                "  One table row.",
                "#}",
                "<td>{{ item.title }}</td>",
                "<td>{{ item.price|money }}</td>",
            ),
        }
        page = Environment(DictLoader(templates)).get_template("page.html")
        with self.assertRaises(TemplateError) as caught:
            page.render(item={"title": "Lamp"})
        self.assertPosition(caught.exception, "row.html:5")

    def test_a_division_by_zero_is_reported_like_every_other_error(self):
        self.assertErrorAt("page.html:2", "<p>\n{{ total / parts }}\n</p>", total=10, parts=0)


if __name__ == "__main__":
    unittest.main()
