export type ProtocolId =
  | "ais140"
  | "gt06"
  | "concoxv5"
  | "jimi"
  | "teltonika"
  | "ruptela"
  | "wialonips"
  | "jt808"
  | "bms"
  | "jt701"
  | "jt709a"
  | "elitech"
  | "eview"
  | "kingwo"
  | "topin"
  | "vmob"
  | "queclink"
  | "tk103"
  | "meitrack";

export type FieldCategory =
  | "framing"
  | "header"
  | "identity"
  | "time"
  | "gps"
  | "io"
  | "battery"
  | "status"
  | "checksum"
  | "payload";

export interface DecodedField {
  key: string;
  label: string;
  value: string | number | boolean;
  unit?: string;
  /** Inclusive byte offset in the displayed raw buffer (or char offset for ASCII). */
  start: number;
  /** Exclusive byte offset in the displayed raw buffer (or char offset for ASCII). */
  end: number;
  raw?: string;
  category: FieldCategory;
  note?: string;
}

export interface ChecksumInfo {
  algorithm: string;
  expected: string;
  actual: string;
  valid: boolean;
  rangeStart: number;
  rangeEnd: number;
}

export interface LocationPoint {
  lat: number;
  lon: number;
  speedKmh?: number;
  course?: number;
  altitudeM?: number;
  satellites?: number;
  timestamp?: string;
  valid?: boolean;
}

export interface BmsCellData {
  packVoltageV?: number;
  currentA?: number;
  socPct?: number;
  cellsMv: number[];
  cellMinMv?: number;
  cellMaxMv?: number;
  cellDiffMv?: number;
  tempsC: number[];
  chgMos?: boolean;
  dsgMos?: boolean;
  protectionBits?: number;
  balanceBits?: number;
}

export interface DecodedPacket {
  protocol: ProtocolId;
  protocolName: string;
  mode: "hex" | "ascii";
  packetType: string;
  summary: string;
  imei?: string;
  variant?: string;
  rawBytes?: number[];
  rawText: string;
  checksum?: ChecksumInfo;
  expectedAck?: {
    hex?: string;
    ascii?: string;
    description: string;
  };
  location?: LocationPoint;
  bms?: BmsCellData;
  fields: DecodedField[];
  warnings: string[];
}

export interface DecodeFailure {
  ok: false;
  protocol?: ProtocolId;
  error: string;
  offset?: number;
}

export interface DecodeSuccess {
  ok: true;
  packet: DecodedPacket;
}

export type DecodeOutcome = DecodeSuccess | DecodeFailure;

export interface SamplePacket {
  id: string;
  label: string;
  protocol: ProtocolId;
  input: string;
  description: string;
}

export interface ProtocolMeta {
  id: ProtocolId;
  slug: string;
  name: string;
  shortName: string;
  mode: "hex" | "ascii" | "both";
  defaultPorts: string;
  tagline: string;
  seoTitle: string;
  seoDescription: string;
  frameFormat: string;
  checksumAlgo: string;
  funnelTarget: {
    label: string;
    url: string;
    pitch: string;
  };
}
