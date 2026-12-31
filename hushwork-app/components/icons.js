"use client";

import {
  ArrowCounterClockwise, ArrowsClockwise, ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Bell, Binoculars, Brain, CalendarBlank, CaretDown, ChartBar, Chat, ChatText,
  Check, CheckCircle, CircleNotch, Info, Key, Repeat, ClockCounterClockwise, Clock, CreditCard, DotsSixVertical, Envelope, Eye, EyeSlash, FileText, FloppyDisk, FlowArrow, Folder, FolderOpen, FolderSimple, Gear, Kanban,
  Lightning, LinkSimple, Copy, Code, List, ListChecks, MagnifyingGlass, Moon, Paperclip, PaperPlaneTilt, Pause, PencilLine, PencilSimple, Play, Plug,
  Broadcast, Plus, Minus, DownloadSimple, Receipt, GitBranch, DotsThreeVertical, MagnifyingGlassPlus, MagnifyingGlassMinus, CornersOut, StopCircle, ArrowUUpLeft, Database, Cpu, CloudCheck, SquaresFour, Robot, ShareNetwork, ShieldCheck, SignOut, Sparkle, Sun, SunHorizon, ArrowsHorizontal, Table, Tag, Trash, Tray, UserPlus, WarningCircle, X, XCircle,
  CursorClick, Keyboard, Mouse, HandPointing, Hourglass, Square, AppWindow,
} from "@phosphor-icons/react";

// One icon family for the whole site (Phosphor). The page asks for icons by short names;
// this table says which Phosphor icon each name means. To swap one icon, change it here.
const ICONS = {
  Search: MagnifyingGlass, Telescope: Binoculars, Brain, Receipt, FileBarChart: ChartBar, Inbox: Tray, Clock, CreditCard,
  PenLine: PencilLine, Send: PaperPlaneTilt, Table, FileText, Mail: Envelope, Tags: Tag, FolderInput: FolderSimple, Bell,
  Zap: Lightning, Sparkles: Sparkle, CircleCheck: CheckCircle, Paperclip, X, Loader2: CircleNotch, ArrowUp, Workflow: FlowArrow,
  Check, Pencil: PencilSimple, RotateCcw: ArrowCounterClockwise, ArrowRight, ArrowDown, ArrowLeft, Sun, Moon, Menu: List,
  MessageSquareText: ChatText, ListChecks, Play, Pause, Folder, FolderOpen, CircleAlert: WarningCircle, Calendar: CalendarBlank,
  MessageSquare: Chat, ListTodo: Kanban, CircleX: XCircle, ShieldCheck, Plug, UserPlus,
  Eye, EyeOff: EyeSlash, SignOut, Trash, Plus, Save: FloppyDisk, History: ClockCounterClockwise, Info, ChevronDown: CaretDown,
  Settings: Gear, GripVertical: DotsSixVertical, Bot: Robot, Share: ShareNetwork, Sunrise: SunHorizon, Compare: ArrowsHorizontal,
  Branch: GitBranch, More: DotsThreeVertical, ZoomIn: MagnifyingGlassPlus, ZoomOut: MagnifyingGlassMinus, Fit: CornersOut, Stop: StopCircle, Undo: ArrowUUpLeft, Database, Cpu, Saved: CloudCheck,
  Link: LinkSimple, Copy, Code, Key, Repeat, RefreshCw: ArrowsClockwise,
  Minus, Download: DownloadSimple, Radar: Broadcast, LayoutGrid: SquaresFour,
  Click: CursorClick, Keyboard, Mouse, Point: HandPointing, Hourglass, Square, AppWindow,
};

// `fallback` is the icon to show when `name` is not in the list (a saved draft with an icon we no longer have).
export function Icon({ name, size = 16, className = "", weight = "regular", fallback }) {
  // hasOwn: only names we listed count. A plain object also "has" names like "constructor" and "toString".
  const known = Object.hasOwn(ICONS, name) ? name : fallback;
  if (!Object.hasOwn(ICONS, known)) return null;
  const Component = ICONS[known];
  return <Component size={size} weight={weight} className={className} aria-hidden="true" />;
}
