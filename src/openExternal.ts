import { errorText, rpc } from "./api";
import { toast } from "./store";

export type ExternalTool = "folder" | "terminal" | "code" | "code-insiders";

export async function openExternal(tool: ExternalTool | string, path: string) {
  const target = path.trim();
  if (!target) {
    toast("Nothing to open", "error");
    return;
  }
  try {
    if (tool === "folder") {
      await rpc("openPath", { path: target });
      return;
    }
    await rpc("openWith", { tool, path: target });
  } catch (error) {
    toast(errorText(error), "error");
  }
}
