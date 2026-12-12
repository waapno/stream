/** NOALBS chat commands. The bot only listens in Kick chat. */
export type Cmd = {
  cmd: string;
  label: string;
  role: "Public" | "Mod" | "Admin";
  arg?: string;
  confirm?: boolean;
};
export const COMMANDS: Cmd[] = [
  { cmd: "!b", label: "Bitrate", role: "Public" },
  { cmd: "!f", label: "Oprava", role: "Mod" },
  { cmd: "!refresh", label: "Refresh", role: "Mod" },
  { cmd: "!obsinfo", label: "OBS info", role: "Mod" },
  { cmd: "!trigger", label: "Práh low", role: "Mod", arg: "kbps" },
  { cmd: "!otrigger", label: "Práh offline", role: "Mod", arg: "kbps" },
  { cmd: "!ss", label: "Scéna…", role: "Mod", arg: "scéna" },
  { cmd: "!privacy", label: "Privacy", role: "Admin" },
  { cmd: "!starting", label: "Starting", role: "Admin" },
  { cmd: "!ending", label: "Ending", role: "Admin" },
  { cmd: "!record", label: "Nahrávání", role: "Admin", confirm: true },
  { cmd: "!start", label: "Start stream", role: "Admin", confirm: true },
  { cmd: "!stop", label: "Stop stream", role: "Admin", confirm: true },
];
export const DEFAULT_SCENES = "LIVE, LOW, BRB";
