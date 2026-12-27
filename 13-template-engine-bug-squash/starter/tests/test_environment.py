"""Loaders, the template cache, include, and rendering more than once."""
import unittest

from helpers import TEMPLATES, TemplateTestCase
from inkwell import DictLoader, Environment, FolderLoader, TemplateNotFound


class CountingLoader(DictLoader):
    """Remembers the name of every template it had to load."""

    def __init__(self, templates):
        super().__init__(templates)
        self.loaded = []

    def load(self, name):
        self.loaded.append(name)
        return super().load(name)


class LoadingTests(TemplateTestCase):
    def test_a_template_is_loaded_only_once(self):
        loader = CountingLoader({"page.txt": "{% include 'row.txt' %}{% include 'row.txt' %}", "row.txt": "x"})
        env = Environment(loader)
        for _ in range(3):
            self.assertText(env.get_template("page.txt").render(), "xx")
        self.assertText(" ".join(sorted(loader.loaded)), "page.txt row.txt", "the list of loaded files")

    def test_a_template_that_the_loader_cannot_find_is_reported_by_name(self):
        for loader in (DictLoader({}), FolderLoader(TEMPLATES)):
            for name in ("nope.html", "../helpers.py"):
                with self.assertRaisesRegex(TemplateNotFound, name):
                    Environment(loader).get_template(name)


class IncludeTests(TemplateTestCase):
    def render(self, name, templates, **variables):
        return Environment(DictLoader(templates)).get_template(name).render(**variables)

    def test_an_included_template_sees_the_variables_of_the_page(self):
        templates = {
            "page.txt": "{% for user in users %}{% include 'user.txt' %}{% endfor %}",
            "user.txt": "{{ loop.index }}:{{ user }}@{{ host }} ",
        }
        text = self.render("page.txt", templates, users=["ada", "ben"], host="web")
        self.assertText(text, "1:ada@web 2:ben@web ", "page.txt")

    def test_a_set_in_an_included_template_does_not_change_the_page(self):
        templates = {
            "page.txt": "{% set x = 1 %}{% include 'part.txt' %}{{ x }}",
            "part.txt": "{% set x = x + 1 %}{{ x }} ",
        }
        self.assertText(self.render("page.txt", templates), "2 1", "page.txt")

    def test_a_cycle_in_an_included_template_goes_on_with_every_include(self):
        templates = {
            "page.txt": "{% for x in xs %}{% include 'row.txt' %}{% endfor %}",
            "row.txt": "{{ x }}={% cycle 'odd' 'even' %} ",
        }
        self.assertText(self.render("page.txt", templates, xs=[1, 2, 3]), "1=odd 2=even 3=odd ", "page.txt")


class RenderAgainTests(TemplateTestCase):
    def test_rendering_a_template_twice_gives_the_same_text_twice(self):
        template = Environment().from_string("{% for x in xs %}{{ x }}={% cycle 'odd' 'even' %} {% endfor %}")
        self.assertText(template.render(xs=[1, 2, 3]), "1=odd 2=even 3=odd ", "the first render")
        self.assertText(template.render(xs=[1, 2, 3]), "1=odd 2=even 3=odd ", "the second render")

    def test_two_pages_that_include_the_same_row_both_start_with_the_first_value(self):
        env = Environment(DictLoader({
            "cart.txt": "{% for x in xs %}{% include 'row.txt' %}{% endfor %}",
            "wishlist.txt": "{% for x in xs %}{% include 'row.txt' %}{% endfor %}",
            "row.txt": "{{ x }}={% cycle 'odd' 'even' %} ",
        }))
        self.assertText(env.get_template("cart.txt").render(xs=[1]), "1=odd ", "cart.txt")
        self.assertText(env.get_template("wishlist.txt").render(xs=[1, 2]), "1=odd 2=even ", "wishlist.txt")

    def test_a_filter_that_renders_a_template_does_not_disturb_the_page(self):
        env = Environment(
            DictLoader({
                "page.txt": "{% for x in xs %}{% include 'mark.txt' %}{{ x|preview }} {% endfor %}",
                "mark.txt": "{% cycle 'a' 'b' %}",
            }),
            filters={"preview": lambda x: f"[{x}{env.get_template('mark.txt').render()}]"},
        )
        self.assertText(env.get_template("page.txt").render(xs=[1, 2, 3]), "a[1a] b[2a] a[3a] ", "page.txt")


if __name__ == "__main__":
    unittest.main()
