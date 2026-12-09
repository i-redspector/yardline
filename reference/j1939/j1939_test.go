package j1939

import (
	"math"
	"testing"
)

func TestParseID(t *testing.T) {
	cases := []struct {
		raw  uint32
		want ID
	}{
		{0x0CF00400, ID{Priority: 3, PGN: 61444, Source: 0x00, Dest: 0xFF}}, // EEC1 from engine
		{0x18FEE500, ID{Priority: 6, PGN: 65253, Source: 0x00, Dest: 0xFF}}, // HOURS
		{0x18FECA03, ID{Priority: 6, PGN: 65226, Source: 0x03, Dest: 0xFF}}, // DM1 from transmission
		{0x18EAFF17, ID{Priority: 6, PGN: 59904, Source: 0x17, Dest: 0xFF}}, // request, PDU1 global
		{0x1CECFF00, ID{Priority: 7, PGN: 60416, Source: 0x00, Dest: 0xFF}}, // TP.CM BAM
	}
	for _, c := range cases {
		got, err := ParseID(c.raw)
		if err != nil || got != c.want {
			t.Errorf("ParseID(%#x) = %+v, %v; want %+v", c.raw, got, err, c.want)
		}
	}
	if _, err := ParseID(0x2CF00400); err == nil {
		t.Error("30-bit id accepted")
	}
}

func find(t *testing.T, vs []Value, spn uint32) Value {
	t.Helper()
	for _, v := range vs {
		if v.SPN == spn {
			return v
		}
	}
	t.Fatalf("SPN %d missing", spn)
	return Value{}
}

func near(a, b float64) bool { return math.Abs(a-b) < 1e-6 }

func TestEngineSpeed(t *testing.T) {
	// 1,650 rpm = 13,200 = 0x3390, torque 40% -> 165
	vs, err := DecodeParams(61444, []byte{0xF0, 0x7D, 165, 0x90, 0x33, 0x00, 0xFF, 0xFF})
	if err != nil {
		t.Fatal(err)
	}
	if v := find(t, vs, 190); v.Quality != OK || !near(v.Value, 1650) {
		t.Errorf("rpm %+v", v)
	}
	if v := find(t, vs, 513); !near(v.Value, 40) {
		t.Errorf("torque %+v", v)
	}
}

func TestEngineHours(t *testing.T) {
	// 4,812.65 h / 0.05 = 96,253 = 0x0001_77FD
	vs, _ := DecodeParams(65253, []byte{0xFD, 0x77, 0x01, 0x00, 0xFF, 0xFF, 0xFF, 0xFF})
	if v := find(t, vs, 247); !near(v.Value, 4812.65) {
		t.Errorf("hours %+v", v)
	}
}

func TestCoolantAndNotAvailableOil(t *testing.T) {
	vs, _ := DecodeParams(65262, []byte{0x87, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF})
	if v := find(t, vs, 110); !near(v.Value, 95) {
		t.Errorf("coolant %+v", v)
	}
	if v := find(t, vs, 175); v.Quality != NotAvailable || v.Value != 0 {
		t.Errorf("oil temp should be not-available, got %+v", v)
	}
}

func TestErrorIndicatorAndRange(t *testing.T) {
	vs, _ := DecodeParams(65276, []byte{0xFF, 0xFE, 0, 0, 0, 0, 0, 0})
	if v := find(t, vs, 96); v.Quality != Error {
		t.Errorf("fuel level error indicator %+v", v)
	}
	vs, _ = DecodeParams(65276, []byte{0xFF, 0xFA, 0, 0, 0, 0, 0, 0}) // 250 * 0.4 = 100%
	if v := find(t, vs, 96); v.Quality != OK || !near(v.Value, 100) {
		t.Errorf("fuel level full %+v", v)
	}
}

func TestFuelRateAndDistance(t *testing.T) {
	vs, _ := DecodeParams(65266, []byte{0x8A, 0x02, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF}) // 650*0.05
	if v := find(t, vs, 183); !near(v.Value, 32.5) {
		t.Errorf("fuel rate %+v", v)
	}
	vs, _ = DecodeParams(65217, []byte{0x40, 0x42, 0x0F, 0x00, 0xFF, 0xFF, 0xFF, 0xFF}) // 1e6*5 m
	if v := find(t, vs, 917); !near(v.Value, 5e6) {
		t.Errorf("distance %+v", v)
	}
}

func TestShortPayload(t *testing.T) {
	if _, err := DecodeParams(65253, []byte{1, 2}); err == nil {
		t.Error("short payload accepted")
	}
	if vs, err := DecodeParams(12345, []byte{}); vs != nil || err != nil {
		t.Error("unknown PGN should return nil, nil")
	}
}

func TestDM1Single(t *testing.T) {
	// Amber lamp on; SPN 110 (coolant temp) FMI 0 (above normal, most severe), 3 occurrences
	m, err := DecodeDM1([]byte{0x04, 0xFF, 0x6E, 0x00, 0x00, 0x03, 0xFF, 0xFF})
	if err != nil {
		t.Fatal(err)
	}
	if m.Lamps.AmberWarning != LampOn || m.Lamps.RedStop != LampOff {
		t.Errorf("lamps %+v", m.Lamps)
	}
	if len(m.DTCs) != 1 || m.DTCs[0] != (DTC{SPN: 110, FMI: 0, OC: 3}) {
		t.Errorf("dtcs %+v", m.DTCs)
	}
}

func TestDM1NoFaults(t *testing.T) {
	m, _ := DecodeDM1([]byte{0x00, 0xFF, 0x00, 0x00, 0x00, 0x00, 0xFF, 0xFF})
	if len(m.DTCs) != 0 {
		t.Errorf("expected no DTCs, got %+v", m.DTCs)
	}
}

func TestDM1HighSPNBits(t *testing.T) {
	// SPN 520192 (0x7F000) uses the 3 high bits in byte 5; FMI 31
	m, _ := DecodeDM1([]byte{0x00, 0xFF, 0x00, 0xF0, 0xFF, 0x01, 0xFF, 0xFF})
	if len(m.DTCs) != 1 || m.DTCs[0].SPN != 0x7F000 || m.DTCs[0].FMI != 31 {
		t.Errorf("got %+v", m.DTCs)
	}
}

func TestBAMReassemblyOfMultiFaultDM1(t *testing.T) {
	// Two faults -> 2 + 8 = 10 bytes -> 2 packets.
	payload := []byte{0x14, 0xFF, 0x6E, 0x00, 0x00, 0x03, 0x64, 0x00, 0x01, 0x01}
	cm := []byte{32, 10, 0, 2, 0xFF, 0xCA, 0xFE, 0x00}
	dt1 := append([]byte{1}, payload[0:7]...)
	dt2 := append([]byte{2}, append(payload[7:10], 0xFF, 0xFF, 0xFF, 0xFF)...)

	a := NewBAMAssembler()
	src := ID{PGN: PGNTPCM, Source: 0x00}
	if _, _, done, err := a.Feed(src, cm); done || err != nil {
		t.Fatal("announce")
	}
	src.PGN = PGNTPDT
	a.Feed(src, dt1)
	pgn, got, done, err := a.Feed(src, dt2)
	if !done || err != nil || pgn != PGNDM1 || len(got) != 10 {
		t.Fatalf("reassembly pgn=%d len=%d done=%v err=%v", pgn, len(got), done, err)
	}
	m, err := DecodeDM1(got)
	if err != nil || len(m.DTCs) != 2 {
		t.Fatalf("dm1 %+v %v", m, err)
	}
	if m.DTCs[1] != (DTC{SPN: 100, FMI: 1, OC: 1}) { // low oil pressure, below normal most severe
		t.Errorf("second dtc %+v", m.DTCs[1])
	}
	if m.Lamps.RedStop != LampOn {
		t.Errorf("red stop lamp should be on: %+v", m.Lamps)
	}
}

func TestBAMOutOfSequence(t *testing.T) {
	a := NewBAMAssembler()
	a.Feed(ID{PGN: PGNTPCM}, []byte{32, 10, 0, 2, 0xFF, 0xCA, 0xFE, 0x00})
	if _, _, _, err := a.Feed(ID{PGN: PGNTPDT}, []byte{2, 0, 0, 0, 0, 0, 0, 0}); err == nil {
		t.Error("out-of-sequence packet accepted")
	}
}
