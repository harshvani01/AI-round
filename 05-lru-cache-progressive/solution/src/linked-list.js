/**
 * A node of a doubly linked list. The list owns `prev` and `next`; `key` and `value` belong to
 * whoever created the node.
 */
export class ListNode {
  constructor(key, value) {
    this.key = key;
    this.value = value;
    this.prev = null;
    this.next = null;
  }
}

/**
 * Doubly linked list with O(1) insertion at the front and O(1) removal of any node.
 * `head` is the front, `tail` is the back; both are null while the list is empty.
 */
export class DoublyLinkedList {
  constructor() {
    this.head = null;
    this.tail = null;
  }

  /** Inserts a detached node at the front and returns it. */
  pushFront(node) {
    node.prev = null;
    node.next = this.head;
    if (this.head) this.head.prev = node;
    else this.tail = node;
    this.head = node;
    return node;
  }

  /** Unlinks a node that is currently in this list. */
  remove(node) {
    if (node.prev) node.prev.next = node.next;
    else this.head = node.next;
    if (node.next) node.next.prev = node.prev;
    else this.tail = node.prev;
    node.prev = null;
    node.next = null;
  }

  /** Moves a node that is already in this list to the front. */
  moveToFront(node) {
    if (node === this.head) return;
    node.prev.next = node.next;
    if (node.next) node.next.prev = node.prev;
    else this.tail = node.prev;
    node.prev = null;
    node.next = this.head;
    this.head.prev = node;
    this.head = node;
  }

  /** Iterates the nodes from the front to the back. */
  *[Symbol.iterator]() {
    for (let node = this.head; node; node = node.next) yield node;
  }
}
