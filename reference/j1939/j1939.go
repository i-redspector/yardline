// Package j1939 decodes the SAE J1939 parameters Yardline uses for hours,
// fuel, health and fault alerts. It is read-only by design: nothing here
// builds frames to transmit on a vehicle bus.
package j1939

import (
	"encoding/binary"
	"fmt"
)

// ID is a decoded 29-bit extended CAN identifier.
type ID struct {
	Priority uint8
	PGN      uint32
	Source   uint8
	Dest     uint8 // 0xFF for broadcast (PDU2) messages
}

// ParseID splits a 29-bit identifier. For PDU1 (PF < 240) the PS byte is a
// destination address and is not part of the PGN.
func ParseID(raw uint32) (ID, error) {
	if raw > 0x1FFFFFFF {
		return ID{}, fmt.Errorf("j1939: identifier %#x exceeds 29 bits", raw)
	}
	prio := uint8(raw >> 26 & 0x7)
	edp := raw >> 25 & 0x1
	dp := raw >> 24 & 0x1
	pf := raw >> 16 & 0xFF
	ps := raw >> 8 & 0xFF
	sa := uint8(raw & 0xFF)
	if edp == 1 {
		return ID{}, fmt.Errorf("j1939: EDP set (ISO 15765-3 or reserved), not J1939")
	}
	id := ID{Priority: prio, Source: sa, Dest: 0xFF}
	if pf < 240 {
		id.PGN = dp<<16 | pf<<8
		id.Dest = uint8(ps)
	} else {
		id.PGN = dp<<16 | pf<<8 | ps
	}
	return id, nil
}

// Quality describes a single decoded value.
type Quality uint8

const (
	OK           Quality = iota
	NotAvailable         // sender says the parameter is not supported / not available
	Error                // sender flags an error indicator
	OutOfRange           // decoded but outside the documented operating range
)

func (q Quality) String() string {
	return [...]string{"ok", "not_available", "error", "out_of_range"}[q]
}

// Value is one decoded SPN. Raw is kept so the original reading is never lost.
type Value struct {
	SPN     uint32
	Name    string
	Unit    string
	Value   float64
	Raw     uint64
	Quality Quality
}

type spnDef struct {
	spn    uint32
	name   string
	unit   string
	start  int // zero-based byte offset
	length int // bytes: 1, 2 or 4
	scale  float64
	offset float64
	min    float64
	max    float64
}

// Key PGNs from the brief. Scaling per SAE J1939-71.
var pgnDefs = map[uint32][]spnDef{
	61444: { // EEC1
		{513, "actual_engine_torque", "%", 2, 1, 1, -125, -125, 125},
		{190, "engine_speed", "rpm", 3, 2, 0.125, 0, 0, 8031.875},
	},
	65253: { // HOURS
		{247, "engine_total_hours", "h", 0, 4, 0.05, 0, 0, 210554060.75},
	},
	65262: { // ET1
		{110, "coolant_temp", "C", 0, 1, 1, -40, -40, 210},
		{175, "oil_temp", "C", 2, 2, 0.03125, -273, -273, 1734.96875},
	},
	65266: { // LFE1
		{183, "fuel_rate", "L/h", 0, 2, 0.05, 0, 0, 3212.75},
	},
	65276: { // DD
		{96, "fuel_level", "%", 1, 1, 0.4, 0, 0, 100},
	},
	65265: { // CCVS1
		{84, "wheel_speed", "km/h", 1, 2, 1.0 / 256, 0, 0, 250.996},
	},
	65217: { // VDHR
		{917, "total_distance", "m", 0, 4, 5, 0, 0, 21055406000},
	},
	65271: { // VEP1
		{168, "battery_potential", "V", 4, 2, 0.05, 0, 0, 3212.75},
	},
}

// Supported reports whether DecodeParams knows the PGN.
func Supported(pgn uint32) bool { _, ok := pgnDefs[pgn]; return ok }

// DecodeParams decodes the SPNs Yardline tracks for a PGN. Unknown PGNs
// return nil, nil: they are stored raw and can be mapped later per make/model.
func DecodeParams(pgn uint32, data []byte) ([]Value, error) {
	defs, ok := pgnDefs[pgn]
	if !ok {
		return nil, nil
	}
	out := make([]Value, 0, len(defs))
	for _, d := range defs {
		if d.start+d.length > len(data) {
			return nil, fmt.Errorf("j1939: PGN %d payload %d bytes, SPN %d needs %d", pgn, len(data), d.spn, d.start+d.length)
		}
		raw := readLE(data[d.start:], d.length)
		v := Value{SPN: d.spn, Name: d.name, Unit: d.unit, Raw: raw, Quality: classify(raw, d.length)}
		if v.Quality == OK {
			v.Value = float64(raw)*d.scale + d.offset
			if v.Value < d.min || v.Value > d.max {
				v.Quality = OutOfRange
			}
		}
		out = append(out, v)
	}
	return out, nil
}

func readLE(b []byte, n int) uint64 {
	switch n {
	case 1:
		return uint64(b[0])
	case 2:
		return uint64(binary.LittleEndian.Uint16(b))
	case 4:
		return uint64(binary.LittleEndian.Uint32(b))
	}
	panic("unsupported length")
}

// classify applies the J1939-71 ranges for continuous parameters:
// the top of the range is reserved for error and not-available indicators.
func classify(raw uint64, n int) Quality {
	switch n {
	case 1:
		switch {
		case raw <= 0xFA:
			return OK
		case raw == 0xFE:
			return Error
		case raw == 0xFF:
			return NotAvailable
		}
		return NotAvailable // 0xFB-0xFD reserved
	case 2:
		switch {
		case raw <= 0xFAFF:
			return OK
		case raw >= 0xFE00 && raw <= 0xFEFF:
			return Error
		}
		return NotAvailable
	case 4:
		switch {
		case raw <= 0xFAFFFFFF:
			return OK
		case raw >= 0xFE000000 && raw <= 0xFEFFFFFF:
			return Error
		}
		return NotAvailable
	}
	return NotAvailable
}
