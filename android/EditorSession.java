package in.boltzvoice.ime;

/**
 * Recording-bound editor lifetime shared by the IME and accessibility mic.
 * Native callers invalidate the epoch on every editor restart or close.
 * An old token must never become valid when the next editor opens.
 */
final class EditorSession {
  private long epoch;
  private boolean active;

  synchronized void open(boolean permitted) {
    epoch++;
    active = permitted;
  }
  synchronized void close() {
    epoch++;
    active = false;
  }
  synchronized long capture() {
    return active ? epoch : -1;
  }
  synchronized boolean valid(long token) {
    return active && token >= 0 && token == epoch;
  }

  // Android InputType's stable class/variation masks and values. Keep this
  // pure Java so we can test field handling without a device or Android mocks.
  static boolean allowsBubble(int inputType,int imeOptions) {
    // Respect IME_FLAG_NO_PERSONALIZED_LEARNING (private/incognito editors).
    return (imeOptions & 0x01000000)==0 && permits(inputType,true);
  }
  static boolean permits(int inputType, boolean textOnly) {
    int kind = inputType & 0x0f;
    int variation = inputType & 0xff0;
    if (kind == 1) { // TYPE_CLASS_TEXT
      // PASSWORD, VISIBLE_PASSWORD and WEB_PASSWORD, regardless of flags.
      return variation != 0x80 && variation != 0x90 && variation != 0xe0;
    }
    if (textOnly) return false;
    if (kind == 2) return variation != 0x10; // TYPE_CLASS_NUMBER / PASSWORD
    // The alternative keyboard can dictate in ordinary phone/date fields.
    return kind == 3 || kind == 4;
  }
}
