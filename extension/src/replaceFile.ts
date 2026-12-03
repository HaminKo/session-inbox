// Writing a small file that other processes read while it changes (.tray-looks, .later). No `vscode`
// import, so the unit tests run in plain Node.
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

// Writes `text` to `dir/name` through a temp name and a rename, so a reader never sees half a file.
// The folder is made if no hook has made it yet. Throws if it can't be done. Writes from one process
// with the same `name` must not overlap: they share the temp name.
export async function replaceFile(dir: string, name: string, text: string): Promise<void> {
  const temp = join(dir, `${name}.${process.pid}.tmp`);
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(temp, text, "utf8");
    await retried(() => rename(temp, join(dir, name)));
  } catch (error) {
    await rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
}

// Runs `action` up to 5 times, 100 ms apart, and throws its last error. For a rename or delete in the
// status folder: on Windows it fails while another process has the file open (the tray reads every 2 s).
export async function retried<T>(action: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await action();
    } catch (error) {
      if (attempt >= 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
}
