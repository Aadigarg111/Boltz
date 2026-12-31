package in.boltzvoice.ime;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicInteger;

public final class EditorSessionTest {
  private static void check(boolean result, String message) {
    if (!result) throw new AssertionError(message);
  }

  private static void fieldTypes() {
    check(!EditorSession.allowsBubble(1,0x01000000),"incognito text");
    check(!EditorSession.allowsBubble(0x81,0),"password");
    check(EditorSession.allowsBubble(1,6),"normal editor");
    // Stable Android InputType bits, including common flags in the high bits.
    for (int flags : new int[]{0, 0x1000, 0x80000, 0x20000 | 0x4000}) {
      for (int type : new int[]{0x81, 0x91, 0xe1, 0x12, 0}) {
        check(!EditorSession.permits(type | flags, true), "floating sensitive field " + type);
        check(!EditorSession.permits(type | flags, false), "keyboard sensitive field " + type);
      }
      for (int type : new int[]{1, 0x21, 0x31, 0x71, 0xa1}) {
        check(EditorSession.permits(type | flags, true), "ordinary text field " + type);
        check(EditorSession.permits(type | flags, false), "ordinary keyboard text field " + type);
      }
      for (int type : new int[]{2, 3, 4}) {
        check(!EditorSession.permits(type | flags, true), "floating non-text field " + type);
        check(EditorSession.permits(type | flags, false), "ordinary numeric/phone/date field " + type);
      }
    }
  }

  private static void editorLifetime() {
    EditorSession editor = new EditorSession();
    check(editor.capture() == -1 && !editor.valid(-1), "initially closed");
    editor.open(true);
    long first = editor.capture();
    check(first >= 0 && editor.valid(first), "first editor is active");
    editor.open(true); // restart may occur without closing input-view
    long restart = editor.capture();
    check(restart != first && !editor.valid(first) && editor.valid(restart), "restart invalidates stale editor");
    editor.close();
    check(editor.capture() == -1 && !editor.valid(restart), "close invalidates editor");
    editor.open(false);
    check(editor.capture() == -1 && !editor.valid(restart), "blocked field stays closed");
    editor.open(true);
    check(!editor.valid(first) && !editor.valid(restart), "new field does not restore old tokens");
  }

  private static void queuedInsertion() throws InterruptedException {
    EditorSession editor = new EditorSession();
    editor.open(true);
    long old = editor.capture();
    AtomicInteger inserted = new AtomicInteger();
    CountDownLatch waiting = new CountDownLatch(1);
    CountDownLatch proceed = new CountDownLatch(1);
    Thread pending = new Thread(() -> {
      waiting.countDown();
      try { proceed.await(); }
      catch (InterruptedException e) { throw new AssertionError(e); }
      if (editor.valid(old)) inserted.incrementAndGet();
    });
    pending.start();
    waiting.await();
    // Native field changes before the pending completion reaches the UI.
    editor.close();
    editor.open(true);
    proceed.countDown();
    pending.join();
    check(inserted.get() == 0, "stale asynchronous insertion rejected");
    if (editor.valid(editor.capture())) inserted.incrementAndGet();
    check(inserted.get() == 1, "fresh editor can accept a new recording");
  }

  public static void main(String[] args) throws Exception {
    fieldTypes();
    editorLifetime();
    queuedInsertion();
    System.out.println("Android editor-session regression passed (field policy, focus/restart lifetime, queued insertion)");
  }
}
