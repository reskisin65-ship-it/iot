export const SMART_ROOM_CONSTANTS = {
  darkThreshold: 2000,
  darkHysteresis: 100,
  motionHoldMs: 30_000,
  buzzerOnC: 30,
  buzzerOffC: 29,
} as const;

export type SmartRoomScenario =
  | "cycle"
  | "bright_motion"
  | "dark_motion"
  | "motion_stop"
  | "temp_high"
  | "temp_low"
  | "dht_fail"
  | "manual_auto";

export type SensorInput = {
  light: number;
  motion: boolean;
  temperature?: number;
  humidity?: number;
  dhtValid: boolean;
};

export type SmartRoomTelemetry = {
  temperature?: number;
  humidity?: number;
  light: number;
  dark: boolean;
  motion: boolean;
  led: boolean;
  buzzer: boolean;
  auto_mode: boolean;
  dht_valid: boolean;
};

export type CommandResult = {
  success: boolean;
  actuator: string;
  value: boolean;
};

export class SmartRoomState {
  private light = 3000;
  private dark = false;
  private motion = false;
  private led = false;
  private buzzer = false;
  private autoMode = true;
  private dhtValid = true;
  private temperature = 29;
  private humidity = 65;
  private lastMotionAt: number | null = null;
  private readonly seenCommands = new Set<string>();

  updateSensors(input: SensorInput, now: number): void {
    this.light = Math.max(0, Math.min(4095, Math.round(input.light)));
    if (this.dark) {
      if (
        this.light >
        SMART_ROOM_CONSTANTS.darkThreshold + SMART_ROOM_CONSTANTS.darkHysteresis
      )
        this.dark = false;
    } else if (
      this.light <
      SMART_ROOM_CONSTANTS.darkThreshold - SMART_ROOM_CONSTANTS.darkHysteresis
    ) {
      this.dark = true;
    }

    if (input.motion) this.lastMotionAt = now;
    this.motion =
      this.lastMotionAt !== null &&
      now - this.lastMotionAt < SMART_ROOM_CONSTANTS.motionHoldMs;

    this.dhtValid = input.dhtValid;
    if (input.dhtValid) {
      if (input.temperature !== undefined) this.temperature = input.temperature;
      if (input.humidity !== undefined) this.humidity = input.humidity;
    }

    this.updateAutomaticLighting();
    this.updateBuzzer();
  }

  handleCommand(
    commandId: string,
    actuator: string,
    value: unknown,
    expiresAt: string,
    now: number,
  ): CommandResult | null {
    if (this.seenCommands.has(commandId)) return null;
    const expiresAtMs = new Date(expiresAt).getTime();
    if (Number.isNaN(expiresAtMs) || expiresAtMs <= now) return null;

    this.seenCommands.add(commandId);
    if (typeof value !== "boolean") {
      return { success: false, actuator, value: false };
    }

    if (actuator === "led") {
      this.autoMode = false;
      this.led = value;
      return { success: true, actuator, value };
    }

    if (actuator === "auto_mode") {
      this.autoMode = value;
      if (value) this.updateAutomaticLighting();
      return { success: true, actuator, value };
    }

    return { success: false, actuator, value };
  }

  telemetry(): SmartRoomTelemetry {
    const values: SmartRoomTelemetry = {
      light: this.light,
      dark: this.dark,
      motion: this.motion,
      led: this.led,
      buzzer: this.buzzer,
      auto_mode: this.autoMode,
      dht_valid: this.dhtValid,
    };
    if (this.dhtValid) {
      values.temperature = this.temperature;
      values.humidity = this.humidity;
    }
    return values;
  }

  private updateAutomaticLighting(): void {
    if (this.autoMode) this.led = this.dark && this.motion;
  }

  private updateBuzzer(): void {
    if (!this.dhtValid) {
      this.buzzer = false;
    } else if (this.temperature > SMART_ROOM_CONSTANTS.buzzerOnC) {
      this.buzzer = true;
    } else if (this.temperature <= SMART_ROOM_CONSTANTS.buzzerOffC) {
      this.buzzer = false;
    }
  }
}

export function createBootMessageId(bootId: string, sequence: number): string {
  return `boot-${bootId}-${String(sequence).padStart(6, "0")}`;
}

const cycle = [
  { durationMs: 12_000, input: brightMotionInput },
  { durationMs: 12_000, input: darkMotionInput },
  { durationMs: 36_000, input: motionStopInput },
  { durationMs: 12_000, input: tempHighInput },
  { durationMs: 12_000, input: tempLowInput },
  { durationMs: 12_000, input: dhtFailInput },
  { durationMs: 12_000, input: brightMotionInput },
] as const;

export function scenarioInput(
  scenario: SmartRoomScenario,
  elapsedMs: number,
): SensorInput {
  if (scenario === "cycle") {
    const total = cycle.reduce((sum, step) => sum + step.durationMs, 0);
    let position = elapsedMs % total;
    for (const step of cycle) {
      if (position < step.durationMs) return step.input(position);
      position -= step.durationMs;
    }
  }

  switch (scenario) {
    case "bright_motion":
      return brightMotionInput();
    case "dark_motion":
      return darkMotionInput();
    case "motion_stop":
      return motionStopInput(elapsedMs);
    case "temp_high":
      return tempHighInput();
    case "temp_low":
      return tempLowInput();
    case "dht_fail":
      return dhtFailInput();
    case "manual_auto":
      return darkMotionInput();
    default:
      return brightMotionInput();
  }
}

function brightMotionInput(): SensorInput {
  return {
    light: 3000,
    motion: true,
    temperature: 29,
    humidity: 65,
    dhtValid: true,
  };
}

function darkMotionInput(): SensorInput {
  return {
    light: 1000,
    motion: true,
    temperature: 29,
    humidity: 65,
    dhtValid: true,
  };
}

function motionStopInput(elapsedMs = 0): SensorInput {
  return {
    light: 1000,
    motion: elapsedMs < 3000,
    temperature: 29,
    humidity: 65,
    dhtValid: true,
  };
}

function tempHighInput(): SensorInput {
  return {
    light: 3000,
    motion: false,
    temperature: 31,
    humidity: 65,
    dhtValid: true,
  };
}

function tempLowInput(): SensorInput {
  return {
    light: 3000,
    motion: false,
    temperature: 28,
    humidity: 65,
    dhtValid: true,
  };
}

function dhtFailInput(): SensorInput {
  return {
    light: 3000,
    motion: false,
    dhtValid: false,
  };
}
