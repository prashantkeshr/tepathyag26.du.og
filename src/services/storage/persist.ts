/** Asks the browser not to clear chats and contacts when space runs low. Some
 * browsers decide silently, some ask; installed apps are usually granted. */
export async function keepData(): Promise<boolean> {
  try {
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return false;
  }
}

export const isKept = () => navigator.storage?.persisted?.().catch(() => false) ?? Promise.resolve(false);
