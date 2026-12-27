"""Complete documents, rendered from the files in tests/templates."""
import re
import unittest

from helpers import TEMPLATES, TemplateTestCase
from inkwell import Environment, FolderLoader


class DocumentTests(TemplateTestCase):
    def setUp(self):
        self.env = Environment(FolderLoader(TEMPLATES))

    def test_two_invoices_have_the_right_amount_and_the_same_row_colours(self):
        lamp = {"title": "Desk lamp", "options": ["brass", "dimmable"], "quantity": 2, "price": 4900}
        bulb = {"title": "Bulb", "options": [], "quantity": 1, "price": 1200}
        cable = {"title": "Cable", "options": ["3 m"], "quantity": 1, "price": 850}
        for customer in ("Ada", "Ben"):
            page = self.env.get_template("invoice.html").render(
                number=7, customer=customer, items=[lamp, bulb, cable], subtotal=11850, discount=1500, deposit=500
            )
            amount = re.search(r"Amount due: \S+(?=<)", page)
            self.assertText(amount.group(), "Amount due: 98.50", f"the invoice for {customer}")
            colours = " ".join(re.findall(r'<tr class="(\w+)">', page))
            self.assertText(colours, "odd even odd", f"the invoice for {customer}")

    def test_a_product_is_sold_out_when_every_piece_is_reserved_or_damaged(self):
        items = [
            {"name": "Lamp", "stock": 5, "reserved": 3, "damaged": 2},
            {"name": "Desk", "stock": 9, "reserved": 1, "damaged": 0},
        ]
        text = self.env.get_template("stock.txt").render(items=items)
        self.assertText(text, "Lamp: sold out\nDesk: in stock\n", "stock.txt")

    def test_a_newsletter_is_built_from_a_template_and_a_footer_in_a_subfolder(self):
        stories = [{"title": "New office", "tags": ["team", "move"]}, {"title": "Summer party", "tags": []}]
        template = self.env.get_template("newsletter.txt")
        self.assertText(
            template.render(name="Ada", stories=stories, sender="The web team"),
            "Hi Ada,\n1. New office (team, move)\n2. Summer party\n-- The web team\n",
            "newsletter.txt",
        )
        self.assertText(
            template.render(stories=[], sender="Ben"), "Hi reader,\nNo news today.\n-- Ben\n", "newsletter.txt"
        )


if __name__ == "__main__":
    unittest.main()
