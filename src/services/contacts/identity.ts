export function deviceId(): string {
  let id = localStorage.getItem("telepathy:device");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("telepathy:device", id);
  }
  return id;
}
