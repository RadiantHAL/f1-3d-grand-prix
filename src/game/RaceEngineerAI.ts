import { type Car, TIRE_SPECS, type TireCompound, type TrackWeather } from "./Car";

export type EngineerPersona = "gianpiero" | "bonnington";

export interface EngineerPersonaProfile {
  id: EngineerPersona;
  name: string;
  shortName: string;
  callsign: string;
  rate: number;
  pitch: number;
  preferredVoices: string[];
  accentLangs: string[];
}

export const ENGINEER_PERSONAS: Record<EngineerPersona, EngineerPersonaProfile> = {
  gianpiero: {
    id: "gianpiero",
    name: "Gianpiero Lambiase",
    shortName: "Gianpiero (GP)",
    callsign: "GP // RACE ENGINEER",
    rate: 1.03,
    pitch: 0.87,
    preferredVoices: ["daniel", "arthur", "oliver", "google uk english male", "alex", "aaron", "ryan", "natural", "enhanced"],
    accentLangs: ["en-gb", "en-ie", "en-au", "en-us"],
  },
  bonnington: {
    id: "bonnington",
    name: "Peter Bonnington",
    shortName: "Peter Bonnington (Bono)",
    callsign: "BONO // RACE ENGINEER",
    rate: 0.99,
    pitch: 0.96,
    preferredVoices: ["oliver", "daniel", "george", "google uk english male", "microsoft ryan", "libby", "natural", "enhanced"],
    accentLangs: ["en-gb", "en-au", "en-ie", "en-us"],
  },
};

export interface RadioVoiceConfig {
  enabled: boolean;
  voiceURI: string;
  rate: number; // 0.7..1.4
  pitch: number; // 0.6..1.4
  persona?: EngineerPersona;
}

export interface RaceEngineerContext {
  player: Car;
  position: number;
  totalCars: number;
  lap: number;
  totalLaps: number;
  weather: TrackWeather;
  sessionKind: "garage" | "timed" | "race";
  gapAheadSecs: number | null;
  gapBehindSecs?: number | null;
  flagStatus?: string;
  safetyCarActive?: boolean;
  vscActive?: boolean;
  bestLapSecs?: number | null;
  question?: string;
  persona?: EngineerPersona;
}

export type EngineerVoiceAction =
  | { action: "box" }
  | { action: "stay_out" }
  | { action: "set_tire"; compound: TireCompound }
  | { action: "repair_wing"; mode: "Yes" | "No" }
  | { action: "wing_adjust"; delta: 1 | -1 }
  | { action: "brake_bias"; delta: 1 | -1 }
  | { action: "push" }
  | { action: "balanced" }
  | { action: "save" }
  | { action: "traction"; level: "off" | "medium" | "full" }
  | { action: "tow" }
  | { action: "camera" }
  | { action: "quiet" }
  | {
      action: "ask";
      topic:
        | "weather"
        | "tires"
        | "gap"
        | "gap_behind"
        | "strategy"
        | "damage"
        | "ers"
        | "fuel"
        | "temps"
        | "laps"
        | "flags"
        | "best_lap"
        | "general";
    };

let cachedVoices: SpeechSynthesisVoice[] = [];
if (typeof window !== "undefined" && "speechSynthesis" in window) {
  const refresh = () => {
    try {
      cachedVoices = window.speechSynthesis.getVoices();
    } catch {
      cachedVoices = [];
    }
  };
  refresh();
  window.speechSynthesis.addEventListener?.("voiceschanged", refresh);
}

function pickHumanVoice(persona: EngineerPersona, explicitURI?: string): SpeechSynthesisVoice | null {
  const voices =
    cachedVoices.length > 0
      ? cachedVoices
      : typeof window !== "undefined" && "speechSynthesis" in window
        ? window.speechSynthesis.getVoices()
        : [];
  if (voices.length === 0) return null;

  if (explicitURI) {
    const exact = voices.find((v) => v.voiceURI === explicitURI);
    if (exact) return exact;
  }

  const profile = ENGINEER_PERSONAS[persona];
  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -999;

  for (const v of voices) {
    const name = v.name.toLowerCase();
    const lang = v.lang.toLowerCase();
    let score = 0;

    if (lang.startsWith("en")) score += 20;
    const langIdx = profile.accentLangs.findIndex((l) => lang.startsWith(l));
    if (langIdx >= 0) score += 24 - langIdx * 5;

    for (let i = 0; i < profile.preferredVoices.length; i++) {
      if (name.includes(profile.preferredVoices[i])) {
        score += 30 - i * 2;
      }
    }
    if (name.includes("neural") || name.includes("natural") || name.includes("premium") || name.includes("enhanced")) {
      score += 18;
    }
    // Avoid novelty robotic voices
    if (name.includes("whisper") || name.includes("zarvox") || name.includes("trinoids") || name.includes("boing") || name.includes("compact")) {
      score -= 60;
    }
    // Differentiate GP vs Bono when multiple English voices exist
    if (persona === "gianpiero" && (name.includes("daniel") || name.includes("arthur") || name.includes("alex") || name.includes("fred"))) {
      score += 14;
    }
    if (persona === "bonnington" && (name.includes("oliver") || name.includes("george") || name.includes("ryan") || name.includes("malcolm") || name.includes("serena"))) {
      score += 14;
    }

    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  }
  return best;
}

let activeUtterance: SpeechSynthesisUtterance | null = null;
let speakTimer: ReturnType<typeof setTimeout> | null = null;

export const RaceEngineerAI = {
  getAvailableVoices(): SpeechSynthesisVoice[] {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
    const list = window.speechSynthesis.getVoices();
    if (list.length > 0) cachedVoices = list;
    return list.length > 0 ? list : cachedVoices;
  },

  speak(text: string, cfg: RadioVoiceConfig): boolean {
    if (!cfg.enabled || !text.trim() || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return false;
    }
    try {
      const synth = window.speechSynthesis;
      if (speakTimer !== null) {
        clearTimeout(speakTimer);
        speakTimer = null;
      }
      const persona: EngineerPersona = cfg.persona ?? "gianpiero";
      const profile = ENGINEER_PERSONAS[persona];
      const utter = new SpeechSynthesisUtterance(text);
      utter.volume = 1.0;
      utter.rate = Math.max(0.75, Math.min(1.35, cfg.voiceURI ? cfg.rate : profile.rate));
      utter.pitch = Math.max(0.65, Math.min(1.35, cfg.voiceURI ? cfg.pitch : profile.pitch));
      const voice = pickHumanVoice(persona, cfg.voiceURI);
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else {
        utter.lang = "en-GB";
      }

      // Hold reference at module scope so Chrome/Safari GC never drops active speech
      activeUtterance = utter;
      utter.onend = () => {
        if (activeUtterance === utter) activeUtterance = null;
      };
      utter.onerror = () => {
        if (activeUtterance === utter) activeUtterance = null;
      };

      const dispatch = () => {
        try {
          synth.resume?.();
          synth.speak(utter);
        } catch {
          if (activeUtterance === utter) activeUtterance = null;
        }
      };

      // Chrome/Brave silently drops utterances when cancel() and speak() run synchronously
      if (synth.speaking || synth.pending) {
        synth.cancel();
        speakTimer = setTimeout(() => {
          speakTimer = null;
          dispatch();
        }, 60);
      } else {
        dispatch();
      }
      return true;
    } catch {
      activeUtterance = null;
      return false;
    }
  },

  parseVoiceCommand(transcript: string): EngineerVoiceAction {
    const q = transcript
      .toLowerCase()
      .replace(/[.,!?;:"()-]+/g, " ")
      .replace(/['’]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!q) return { action: "ask", topic: "general" };

    // Cancel pit first so "don't box" / "stay out" doesn't trigger box
    if (
      q.includes("stay out") ||
      q.includes("state out") ||
      q.includes("stayed out") ||
      q.includes("staying out") ||
      q.includes("cancel pit") ||
      q.includes("abort pit") ||
      q.includes("dont box") ||
      q.includes("no pit")
    ) {
      return { action: "stay_out" };
    }

    // Quiet / Leave me alone
    if (
      q.includes("leave me alone") ||
      q.includes("shut up") ||
      q.includes("quiet") ||
      q.includes("radio off") ||
      q.includes("no more radio")
    ) {
      return { action: "quiet" };
    }

    // Front wing repair toggle
    if (
      q.includes("don't repair") ||
      q.includes("dont repair") ||
      q.includes("no wing") ||
      q.includes("skip repair")
    ) {
      return { action: "repair_wing", mode: "No" };
    }
    if (
      q.includes("repair wing") ||
      q.includes("change wing") ||
      q.includes("new wing") ||
      q.includes("fix wing") ||
      q.includes("replace wing")
    ) {
      return { action: "repair_wing", mode: "Yes" };
    }

    // Aero wing adjustments
    if (
      q.includes("more wing") ||
      q.includes("more front wing") ||
      q.includes("more downforce") ||
      q.includes("wing up") ||
      q.includes("understeer")
    ) {
      return { action: "wing_adjust", delta: 1 };
    }
    if (
      q.includes("less wing") ||
      q.includes("less front wing") ||
      q.includes("less downforce") ||
      q.includes("wing down") ||
      q.includes("oversteer")
    ) {
      return { action: "wing_adjust", delta: -1 };
    }

    // Brake bias adjustments
    if (q.includes("brake forward") || q.includes("front brake") || q.includes("brake plus")) {
      return { action: "brake_bias", delta: 1 };
    }
    if (q.includes("brake rear") || q.includes("rear brake") || q.includes("brake back") || q.includes("brake minus")) {
      return { action: "brake_bias", delta: -1 };
    }

    // Traction control commands
    if (q.includes("traction off") || q.includes("tc off")) {
      return { action: "traction", level: "off" };
    }
    if (q.includes("traction full") || q.includes("tc full") || q.includes("full traction")) {
      return { action: "traction", level: "full" };
    }
    if (q.includes("traction medium") || q.includes("tc medium")) {
      return { action: "traction", level: "medium" };
    }

    // Camera switch
    if (q.includes("change camera") || q.includes("change view") || q === "camera" || q.includes("cockpit view") || q.includes("tv cam")) {
      return { action: "camera" };
    }

    // Compound switches (with accent/phonetic tolerances)
    if (
      q.includes("full wet") ||
      q.includes("wets") ||
      /\bwet\b/.test(q) ||
      q.includes("rain tyre") ||
      q.includes("rain tire")
    ) {
      if (!q.includes("weather") && !q.includes("whether") && !q.includes("how")) {
        return { action: "set_tire", compound: "wet" };
      }
    }
    if (
      q.includes("intermediate") ||
      q.includes("inters") ||
      /\binter\b/.test(q) ||
      /\benters\b/.test(q) ||
      /\benter\b/.test(q) ||
      /\binners\b/.test(q)
    ) {
      return { action: "set_tire", compound: "inter" };
    }
    if (q.includes("softs") || /\bsoft\b/.test(q) || /\bsofter\b/.test(q) || /\bsauce\b/.test(q)) {
      return { action: "set_tire", compound: "soft" };
    }
    if (
      q.includes("mediums") ||
      /\bmedium\b/.test(q) ||
      /\bmed\b/.test(q) ||
      /\bmeds\b/.test(q) ||
      /\bmedian\b/.test(q)
    ) {
      return { action: "set_tire", compound: "medium" };
    }
    if (q.includes("hards") || /\bhard\b/.test(q) || /\bheart\b/.test(q) || /\bhearts\b/.test(q)) {
      return { action: "set_tire", compound: "hard" };
    }

    // Explicit BOX / PIT command (with accent/phonetic tolerances)
    if (
      q.includes("box box") ||
      q.includes("fox box") ||
      /\bbox\b/.test(q) ||
      /\bbucks\b/.test(q) ||
      /\bboxer\b/.test(q) ||
      /\bbarks\b/.test(q) ||
      /\bvox\b/.test(q) ||
      q.includes("pit now") ||
      q.includes("coming in") ||
      q.includes("pit stop") ||
      q.includes("pit this lap") ||
      q === "pit"
    ) {
      return { action: "box" };
    }

    // Mode commands
    if (
      q.includes("hammer time") ||
      /\bhammer\b/.test(q) ||
      q.includes("push") ||
      q.includes("attack") ||
      q.includes("mode 3") ||
      q.includes("full power") ||
      q.includes("overtake") ||
      q.includes("battery dump") ||
      q.includes("full deploy")
    ) {
      return { action: "push" };
    }
    if (
      q.includes("standard mode") ||
      q.includes("balanced") ||
      q.includes("mode 2") ||
      q.includes("normal mode")
    ) {
      return { action: "balanced" };
    }
    if (
      q.includes("save") ||
      q.includes("conserve") ||
      q.includes("lift and coast") ||
      q.includes("mode 1") ||
      q.includes("lean") ||
      q.includes("harvest") ||
      q.includes("recharge") ||
      q.includes("charge battery")
    ) {
      return { action: "save" };
    }
    if (q.includes("tow") || q.includes("slipstream") || q.includes("teammate")) {
      return { action: "tow" };
    }

    // Telemetry & race-control questions
    if (q.includes("gap behind") || q.includes("behind me") || q.includes("who is behind") || q.includes("behind")) {
      return { action: "ask", topic: "gap_behind" };
    }
    if (q.includes("fuel") || q.includes("tank")) {
      return { action: "ask", topic: "fuel" };
    }
    if (q.includes("temp") || q.includes("overheat") || q.includes("brake temp") || q.includes("hot")) {
      return { action: "ask", topic: "temps" };
    }
    if (q.includes("laps left") || q.includes("how many laps") || q.includes("remaining laps") || q === "laps") {
      return { action: "ask", topic: "laps" };
    }
    if (q.includes("safety car") || q.includes("vsc") || q.includes("flag") || q.includes("yellow") || q.includes("red flag")) {
      return { action: "ask", topic: "flags" };
    }
    if (q.includes("fastest lap") || q.includes("best lap") || q.includes("lap time")) {
      return { action: "ask", topic: "best_lap" };
    }
    if (q.includes("weather") || q.includes("whether") || q.includes("rain") || q.includes("forecast")) {
      return { action: "ask", topic: "weather" };
    }
    if (q.includes("tire") || q.includes("tyre") || q.includes("wear") || q.includes("deg")) {
      return { action: "ask", topic: "tires" };
    }
    if (q.includes("gap") || q.includes("pos") || q.includes("ahead") || q.includes("delta") || q.includes("pace")) {
      return { action: "ask", topic: "gap" };
    }
    if (q.includes("damage") || q.includes("wing") || q.includes("car")) {
      return { action: "ask", topic: "damage" };
    }
    if (q.includes("ers") || q.includes("battery") || q.includes("boost")) {
      return { action: "ask", topic: "ers" };
    }
    if (q.includes("strategy") || q.includes("window")) {
      return { action: "ask", topic: "strategy" };
    }
    return { action: "ask", topic: "general" };
  },

  confirmAction(
    action: EngineerVoiceAction,
    persona: EngineerPersona,
    nextCompound?: TireCompound,
    detail?: string
  ): string {
    const isBono = persona === "bonnington";
    switch (action.action) {
      case "box":
        return isBono
          ? `Box, box, box! Copy that mate, box this lap. Watch the pit limiter.`
          : `Copy. Box this lap, box box. Stay inside the white line, watch 60 limiter.`;
      case "stay_out":
        return isBono
          ? `Stay out, stay out! Okay, cancelling pit stop, keep your head down.`
          : `Understood, stay out. Pit call cancelled. Focus on the exit.`;
      case "set_tire": {
        const label = TIRE_SPECS[nextCompound ?? action.compound].label;
        return isBono
          ? `Copy mate, ${label} tyres ready for your next stop.`
          : `Affirmative. ${label} set queued for the crew.`;
      }
      case "repair_wing":
        return action.mode === "Yes"
          ? isBono
            ? `Copy mate, front wing change added to the next stop.`
            : `Affirmative, wing replacement queued for pit stop.`
          : isBono
            ? `Copy, skipping wing repair to save time in the box.`
            : `Understood, no wing change. Quick stop only.`;
      case "wing_adjust":
        return isBono
          ? `Copy, front wing set to ${detail ?? "updated"} for the next stop.`
          : `Wing target ${detail ?? "adjusted"} logged for pit entry.`;
      case "brake_bias":
        return isBono
          ? `Brake balance shifted to ${detail ?? "updated"} percent front, mate.`
          : `Brake bias ${detail ?? "updated"} percent. Check turn-in.`;
      case "push":
        return isBono
          ? `Okay mate, it's Hammer Time! ERS Mode 3, Rich mix. Let's go!`
          : `Mode push, ERS 3, Rich fuel. Maximum deploy on the straights.`;
      case "balanced":
        return isBono
          ? `Copy, back to balanced mode. ERS 2, Standard fuel.`
          : `Mode standard. ERS 2, balanced fuel map.`;
      case "save":
        return isBono
          ? `Copy, conserving tyres and battery. Mode 1, Lean mix, keep it smooth.`
          : `Copy. ERS 1, Lean mix. Manage the rear temperatures.`;
      case "traction":
        return isBono
          ? `Traction control set to ${action.level}, mate.`
          : `TC set to ${action.level}. Smooth on the throttle.`;
      case "tow":
        return isBono
          ? `Teammate informed — aggressive pace, catch the slipstream down the straight!`
          : `Copy, teammate on aggressive tow. Pick up the slipstream cleanly.`;
      case "camera":
        return isBono ? `Switching camera view, mate.` : `Camera cycled.`;
      case "quiet":
        return isBono
          ? `Copy mate, leaving you to it. Say E when you need me.`
          : `Copy. Radio silent.`;
      default:
        return isBono ? `Copy mate, loud and clear.` : `Copy that.`;
    }
  },

  generateMessage(ctx: RaceEngineerContext): string {
    const p = ctx.player;
    const persona: EngineerPersona = ctx.persona ?? "gianpiero";
    const isBono = persona === "bonnington";
    const q = (ctx.question ?? "").trim().toLowerCase();
    const wear = Math.round(p.tireWear);
    const ers = Math.round(p.ers);
    const dmgPct = Math.round(
      Math.max(p.frontWingDamage, p.rearWingDamage, p.suspensionDamage) * 100
    );
    const tireLabel = TIRE_SPECS[p.tireCompound].label;
    const nextLabel = TIRE_SPECS[p.nextTireCompound].label;

    if (q) {
      if (q.includes("gap behind") || q.includes("behind me") || q.includes("who is behind") || q === "behind") {
        if (ctx.position >= ctx.totalCars) {
          return isBono ? `Track is clear behind you mate, push on.` : `Clear behind. Focus forward.`;
        }
        const g = ctx.gapBehindSecs;
        return g !== null && g !== undefined
          ? isBono
            ? `Car behind is ${g.toFixed(1)} seconds back. ${g < 1.3 ? "Watch your mirrors, defend the inside!" : "Good cushion mate."}`
            : `Gap behind ${g.toFixed(1)} seconds. ${g < 1.3 ? "Inside DRS threat — cover the apex." : "Gap is comfortable."}`
          : isBono
            ? `Car behind is closing, watch your mirrors.`
            : `Monitor mirrors, gap behind is tight.`;
      }
      if (q.includes("fuel") || q.includes("tank")) {
        const fuel = Math.round(p.fuel);
        return isBono
          ? `Fuel is at ${fuel} percent on ${p.setup.fuelMix} mix. ${fuel < 25 ? "Go Lean when you can mate." : "Looks comfortable."}`
          : `Fuel ${fuel} percent, ${p.setup.fuelMix} map. ${fuel < 25 ? "Switch to Lean mix soon." : "On target."}`;
      }
      if (q.includes("temp") || q.includes("overheat") || q.includes("brake temp") || q.includes("hot")) {
        const t = Math.round(p.tireTemp);
        return isBono
          ? `Tyre core temperature is ${t} degrees Celsius. ${t > 105 ? "Running hot mate, ease off the kerb slides." : t < 72 ? "Still cold, keep building heat." : "Right in the window."}`
          : `Average tyre temp ${t} degrees. ${t > 105 ? "Overheating — smooth inputs." : t < 72 ? "Below window, push gently." : "Optimal window."}`;
      }
      if (q.includes("laps left") || q.includes("how many laps") || q.includes("remaining laps") || q === "laps") {
        const rem = Math.max(0, ctx.totalLaps - ctx.lap + 1);
        return ctx.sessionKind === "race"
          ? isBono
            ? `${rem} lap${rem === 1 ? "" : "s"} to go mate, keep pushing!`
            : `${rem} lap${rem === 1 ? "" : "s"} remaining.`
          : isBono
            ? `We're on lap ${ctx.lap} of the timed session.`
            : `Lap ${ctx.lap}. Timed session active.`;
      }
      if (q.includes("safety car") || q.includes("vsc") || q.includes("flag") || q.includes("yellow") || q.includes("red flag")) {
        if (ctx.safetyCarActive) {
          return isBono
            ? `Safety Car is deployed mate. Hold position, no overtaking.`
            : `Safety Car on track. Queue up, no overtaking.`;
        }
        if (ctx.vscActive) {
          return isBono
            ? `Virtual Safety Car active mate, watch your delta speed.`
            : `VSC active. Maintain target delta.`;
        }
        const f = (ctx.flagStatus ?? "GREEN").toUpperCase();
        return isBono
          ? `${f} flag conditions mate. ${f === "GREEN" ? "All clear, race on!" : "Stay alert through the sector."}`
          : `${f} flag. ${f === "GREEN" ? "Track clear." : "Proceed with caution."}`;
      }
      if (q.includes("fastest lap") || q.includes("best lap") || q.includes("lap time")) {
        if (ctx.bestLapSecs && ctx.bestLapSecs > 0) {
          const mins = Math.floor(ctx.bestLapSecs / 60);
          const secs = (ctx.bestLapSecs % 60).toFixed(2).padStart(5, "0");
          return isBono
            ? `Your best lap is ${mins}:${secs} mate. Purple sectors incoming!`
            : `Personal best ${mins}:${secs}.`;
        }
        return isBono
          ? `No timed lap on the board yet mate, keep pushing.`
          : `No clean lap time set yet.`;
      }
      if (q.includes("tire") || q.includes("tyre") || q.includes("wear") || q.includes("deg")) {
        if (wear < 35) {
          return isBono
            ? `Tyres are dropping off mate, ${wear} percent on ${tireLabel}s. Box, box for fresh ${nextLabel}s.`
            : `Tyres critical at ${wear} percent on ${tireLabel}s. Box this lap for ${nextLabel}s.`;
        }
        return isBono
          ? `${tireLabel}s are looking good at ${wear} percent life. Keep managing the corners.`
          : `${tireLabel}s at ${wear} percent. ${p.tirePushLevel === "PUSHING" ? "You're leaning hard on them — be tidy." : "Degradation is on target."}`;
      }
      if (q.includes("weather") || q.includes("rain") || q.includes("wet")) {
        if (ctx.weather === "wet") {
          return isBono
            ? `Heavy rain across the circuit mate. Full Wets are the only call right now.`
            : `Heavy wet, standing water everywhere. We need Full Wet tyres.`;
        }
        if (ctx.weather === "damp") {
          return isBono
            ? `Track is getting damp, mate. Inters are the quickest tyre out there.`
            : `Damp conditions. Switch to Intermediates when you can.`;
        }
        return isBono
          ? `Dry track, radar looks clean for now. Slicks are optimal.`
          : `Dry track, grip is good. Stay on slicks and monitor the radar.`;
      }
      if (q.includes("damage") || q.includes("wing") || q.includes("car")) {
        return dmgPct >= 20
          ? isBono
            ? `We're seeing ${dmgPct} percent damage mate. Say box box if you want a wing change.`
            : `${dmgPct} percent damage reported. Costing us downforce — consider boxing.`
          : isBono
            ? `Car looks clean mate, ${dmgPct} percent damage. All good.`
            : `Data is clean, ${dmgPct} percent damage. Keep pushing.`;
      }
      if (q.includes("ers") || q.includes("battery") || q.includes("boost")) {
        return isBono
          ? `Battery is at ${ers} percent on mode ${p.setup.ersLevel}. ${ers > 60 ? "Use it on the straights, Hammer Time when ready." : "Recharge in the braking zones."}`
          : `ERS at ${ers} percent, mode ${p.setup.ersLevel}. ${ers > 60 ? "Deploy down the main straight." : "Harvest on braking."}`;
      }
      if (q.includes("gap") || q.includes("pos") || q.includes("ahead") || q.includes("delta")) {
        if (ctx.position === 1) {
          return isBono
            ? `You lead the Grand Prix, mate! P1, just bring it home cleanly.`
            : `You're P1. Manage the gap and keep it between the white lines.`;
        }
        return isBono
          ? `You're P${ctx.position} of ${ctx.totalCars}. ${ctx.gapAheadSecs !== null ? `Gap ahead is ${ctx.gapAheadSecs.toFixed(1)} seconds. You've got the pace.` : "Keep your head down!"}`
          : `P${ctx.position} of ${ctx.totalCars}. ${ctx.gapAheadSecs !== null ? `Gap ahead ${ctx.gapAheadSecs.toFixed(1)} seconds.` : "Head down."}`;
      }
      if (q.includes("box") || q.includes("pit") || q.includes("strategy")) {
        return isBono
          ? `Pit window is open for ${nextLabel}s mate. Just say box box and we'll bring you in.`
          : `Pit window open for ${nextLabel}s. Say box box to confirm this lap.`;
      }
    }

    if (ctx.sessionKind === "garage") {
      return isBono
        ? `Garage ready mate, ${ctx.weather.toUpperCase()} track. Hit Enter when you want to roll out.`
        : `Car is set. ${ctx.weather.toUpperCase()} conditions. Press Enter when ready.`;
    }
    if (p.pitRequested) {
      return isBono
        ? `Box, box, box this lap! Fitting ${nextLabel}s, watch the 60 limiter.`
        : `Box this lap, box box. Fitting ${nextLabel}s. Watch pit entry speed.`;
    }
    if (dmgPct >= 30) {
      return isBono
        ? `We need to box for repairs mate, ${dmgPct} percent damage.`
        : `Box for damage check. ${dmgPct} percent loss is hurting lap time.`;
    }
    if (ctx.weather === "wet" && p.tireCompound !== "wet") {
      return isBono
        ? `Heavy rain! Box for Full Wets right away, mate.`
        : `Heavy rain intensifying. Box for Full Wet tyres now.`;
    }
    if (ctx.weather === "damp" && p.tireCompound !== "inter" && p.tireCompound !== "wet") {
      return isBono
        ? `Getting slippery out there mate, Intermediates recommended.`
        : `Track is damp. Recommend boxing for Intermediates.`;
    }
    if (wear < 35) {
      return isBono
        ? `Tyres are down to ${wear} percent. Box, box for fresh ${nextLabel}s.`
        : `Tyres falling off at ${wear} percent. Box this lap for ${nextLabel}s.`;
    }
    if (ctx.position === 1 && ctx.lap >= ctx.totalLaps && ctx.sessionKind === "race") {
      return isBono
        ? `Final lap mate! You're leading — bring it home, get in there!`
        : `Final lap, P1. Keep it clean and bring it home.`;
    }
    if (ctx.position === 1) {
      return isBono
        ? `Leading in P1, mate. ${tireLabel}s at ${wear} percent, ERS ${ers} percent.`
        : `P1. ${tireLabel}s ${wear} percent, ERS ${ers} percent. Control the pace.`;
    }
    if (ctx.gapAheadSecs !== null && ctx.gapAheadSecs < 1.8) {
      return isBono
        ? `You're right on his gearbox! DRS range, Hammer Time mate!`
        : `Inside DRS range. ERS at ${ers} percent, send it down the straight.`;
    }
    return isBono
      ? `P${ctx.position} of ${ctx.totalCars}, lap ${ctx.lap}. Tyres ${wear} percent, ERS ${ers} percent. Keep your head down.`
      : `Copy, P${ctx.position} of ${ctx.totalCars}. Lap ${ctx.lap}. Tyres ${wear} percent, ERS ${ers} percent.`;
  },
};
