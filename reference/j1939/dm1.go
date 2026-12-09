package j1939

import "fmt"

// PGN numbers used for diagnostics and transport.
const (
	PGNDM1  uint32 = 65226 // active diagnostic trouble codes
	PGNTPCM uint32 = 60416 // transport protocol, connection management
	PGNTPDT uint32 = 60160 // transport protocol, data transfer
)

// LampState is a two-bit lamp status from DM1 byte 1.
type LampState uint8

const (
	LampOff LampState = iota
	LampOn
	LampErr
	LampNA
)

// Lamps is the lamp status block at the start of every DM1.
type Lamps struct {
	MIL, RedStop, AmberWarning, Protect LampState
}

// DTC is one diagnostic trouble code.
type DTC struct {
	SPN uint32 // 19 bits
	FMI uint8  // failure mode identifier, 5 bits
	OC  uint8  // occurrence count, 7 bits (127 = not available)
	CM  bool   // conversion method bit; must be 0 for version 4 encoding
}

func (d DTC) String() string { return fmt.Sprintf("SPN %d FMI %d (x%d)", d.SPN, d.FMI, d.OC) }

// DM1 is a decoded active fault message.
type DM1 struct {
	Lamps Lamps
	DTCs  []DTC
}

// DecodeDM1 decodes a DM1 payload: 8 bytes in a single frame, or the
// reassembled transport-protocol payload when more than one fault is active.
func DecodeDM1(data []byte) (DM1, error) {
	if len(data) < 6 {
		return DM1{}, fmt.Errorf("j1939: DM1 needs at least 6 bytes, got %d", len(data))
	}
	b := data[0]
	m := DM1{Lamps: Lamps{
		MIL:          LampState(b >> 6 & 3),
		RedStop:      LampState(b >> 4 & 3),
		AmberWarning: LampState(b >> 2 & 3),
		Protect:      LampState(b & 3),
	}}
	for i := 2; i+4 <= len(data); i += 4 {
		d := data[i : i+4]
		spn := uint32(d[0]) | uint32(d[1])<<8 | uint32(d[2]>>5)<<16
		fmi := d[2] & 0x1F
		cm := d[3]&0x80 != 0
		oc := d[3] & 0x7F
		// "No active faults" is sent as SPN 0 / FMI 0, and padding as all ones.
		if (spn == 0 && fmi == 0) || (spn == 0x7FFFF && fmi == 0x1F) {
			continue
		}
		if cm {
			return m, fmt.Errorf("j1939: DM1 uses a pre-version-4 SPN conversion method; decode per ECU profile")
		}
		m.DTCs = append(m.DTCs, DTC{SPN: spn, FMI: fmi, OC: oc})
	}
	return m, nil
}

// BAMAssembler reassembles broadcast (BAM) multi-packet messages per source
// address. A new announce from the same source discards an unfinished one.
type BAMAssembler struct {
	sessions map[uint8]*bamSession
}

type bamSession struct {
	pgn     uint32
	size    int
	packets int
	next    uint8
	buf     []byte
}

func NewBAMAssembler() *BAMAssembler { return &BAMAssembler{sessions: map[uint8]*bamSession{}} }

// Feed takes one TP.CM or TP.DT frame. When a message completes it returns
// its PGN and payload with done == true.
func (a *BAMAssembler) Feed(id ID, data []byte) (pgn uint32, payload []byte, done bool, err error) {
	if len(data) != 8 {
		return 0, nil, false, fmt.Errorf("j1939: transport frame must be 8 bytes")
	}
	switch id.PGN {
	case PGNTPCM:
		if data[0] != 32 { // only BAM; RTS/CTS is peer-to-peer and not used by passive monitors
			return 0, nil, false, nil
		}
		size := int(data[1]) | int(data[2])<<8
		packets := int(data[3])
		if size < 9 || size > 1785 || packets != (size+6)/7 {
			return 0, nil, false, fmt.Errorf("j1939: invalid BAM announce size=%d packets=%d", size, packets)
		}
		a.sessions[id.Source] = &bamSession{
			pgn:  uint32(data[5]) | uint32(data[6])<<8 | uint32(data[7])<<16,
			size: size, packets: packets, next: 1, buf: make([]byte, 0, packets*7),
		}
	case PGNTPDT:
		s := a.sessions[id.Source]
		if s == nil {
			return 0, nil, false, nil // data without an announce: ignore
		}
		if data[0] != s.next {
			delete(a.sessions, id.Source)
			return 0, nil, false, fmt.Errorf("j1939: BAM from SA %d out of sequence: got %d want %d", id.Source, data[0], s.next)
		}
		s.buf = append(s.buf, data[1:]...)
		s.next++
		if int(s.next) > s.packets {
			delete(a.sessions, id.Source)
			return s.pgn, s.buf[:s.size], true, nil
		}
	}
	return 0, nil, false, nil
}
