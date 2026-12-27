"""Comments, raw blocks and whitespace control."""
import unittest

from helpers import TemplateTestCase, lines


class LayoutTests(TemplateTestCase):
    def test_a_comment_prints_nothing_and_its_content_is_ignored(self):
        self.assertRenders("a{# {{ nope }} {% nope %} #}b", "ab")

    def test_a_raw_block_is_copied_as_it_is(self):
        self.assertRenders("{% raw %}{{ name }} {% if %} {# x #}{% endraw %}!", "{{ name }} {% if %} {# x #}!")

    def test_a_dash_removes_the_whitespace_and_line_breaks_on_its_side(self):
        self.assertRenders("a \n {{- 1 }} b {{ 2 -}} \n\n c", "a1 b 2c")

    def test_a_dash_works_for_tags_and_comments_too(self):
        source = lines(
            "<ul>",
            "{%- for x in xs -%}",
            "  <li>{{ x }}</li>",
            "{%- endfor %}",
            "{#- end of the list -#}",
            "</ul>",
        )
        self.assertRenders(source, "<ul><li>1</li><li>2</li></ul>", xs=[1, 2])


if __name__ == "__main__":
    unittest.main()
