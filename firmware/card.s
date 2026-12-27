; Effects from the SD card at switch-on (firmware 1.04-M3; included by fx.s when M3 is defined). What it does: README.md.
;
; Korg's start-up mounts the card and loads 0.p3a with slot 1 lent for writing (0x5964). The mount (0x221E2, called only there) lets the card go at once
; if there is no 0.p3a, so fx_card stands inside it, at 0x22208, where the card is mounted and its folder read: before 0.p3a, and with or without it. It looks
; for 00.SYX in the root folder and takes the same messages as MIDI from it, op 4 and op 5 ONLY. A store goes into the big memory at once. A commit is
; only noted: the main loop (fx_pad) carries it out when slot 1 is back, by the same code as a commit by MIDI, so an effect is used only if what is in the big
; memory has the right CRC. MUTE held at switch-on: the card's effects are left alone.
; BUF is the MIDI parser's too, and Korg's file code runs that parser while it waits (0x1FDD8). At this point of start-up that is safe: no SysEx is taken until
; the settings are loaded (0xFFC098 is still 0; 0x3D7C, 0x3E56). A hook after 0x5998 would clash.
; Everything ends: the folder after ENTRIES, the file after its size, which is at most CARD_MAX; a read that fails ends it.

FIRST   = 0x1E696       ; er0 = the root folder's first entry, 32 bytes, or 0
NEXT    = 0x1E6BA       ; the next, or 0
OPEN    = 0x1EA2C       ; er0 = the entry's number: ready to read; er0 = the file's size or 0
READ    = 0x1EA88       ; er0 = where: the next 512 bytes; r0 = 0 if well
CLOSE   = 0x1EA58       ; er0 = where: reads on to the end of what the card was asked for
ATBOOT  = 0xFFD629      ; what stock sets to 1 where the hook is
BLOCK   = 0xFFB000      ; 512: where stock reads the card's blocks to
KEYS2   = 0xFFDF6A      ; bit 2 clear: MUTE held (no power-on combination of Korg's has it)
MAPPED  = 0xFFD624      ; 6: the card is mounted and its folder read
ENTRIES = 2048
CARD_MAX = 0x8000
MSG_MAX = 0x7E          ; bytes between F0 and F7 that are kept: BUF is 0x80 long

NOTED   = 0xFFE90E      ; 1: not 0 while commits from the card wait
TRIED   = 0xFFE90F      ; 1: not 0 once a commit from the card has had slot 1
RECALL  = 0x76D8        ; the program memory in 0xFFBDAC afresh: its program, HOLD, FX DEPTH and held pad place. What start-up and a PROGRAM MEMORY press use
MEMORY  = 0xFFBDAC      ; that memory in RAM: program, bit 0 = HOLD, held X (2), held Y (2), depth. Only WRITE takes it on to the settings memory, after filling it itself
STATE   = 0xFFFFCE      ; bit 1: HOLD
HELDX   = 0xFFE1EE
HELDY   = 0xFFE1F0
DEPTH   = 0xFFE207
NOTES   = 0xFFE910      ; 8 x 4: program, pieces, CRC; pieces 0 = none

fx_card:
        mov.l   er2,@-er7
        mov.l   er3,@-er7
        mov.l   er4,@-er7
        mov.l   er5,@-er7
        mov.l   er6,@-er7
        mov.b   @KEYS2:32,r0l
        btst    #2,r0l
        beq     ca9:16
        mov.b   @MAPPED:32,r0l
        cmp.b   #6,r0l
        bne     ca9:16
        mov.b   @SLOT1BY:32,r0l         ; start-up has lent slot 1 for writing
        cmp.b   #1,r0l
        bne     ca9:16
        sub.l   er4,er4                 ; er4 = the entry's number
        jsr     @FIRST:24
ca1:    mov.l   er0,er0
        beq     ca9:16
        mov.l   @er0,er1                ; "00      SYX", and neither a folder nor a volume's name
        cmp.l   #0x30302020,er1
        bne     ca2
        mov.l   @(4,er0),er1
        cmp.l   #0x20202020,er1
        bne     ca2
        mov.l   @(8,er0),er1
        mov.b   r1l,r2l
        mov.b   #0x20,r1l
        cmp.l   #0x53595820,er1
        bne     ca2
        and.b   #0x18,r2l
        beq     ca3
ca2:    inc.w   #1,r4
        cmp.w   #ENTRIES,r4
        bhs     ca9:16
        jsr     @NEXT:24
        bra     ca1
ca3:    mov.l   er4,er0
        jsr     @OPEN:24
        mov.l   er0,er6                 ; er6 = bytes left
        beq     ca9:16
        cmp.l   #CARD_MAX,er6
        bhi     ca8:16
        mov.w   #0xFFFF,r5              ; r5 = bytes of this message, or -1: not in one
ca4:    mov.l   #BLOCK,er0
        jsr     @READ:24
        mov.w   r0,r0
        bne     ca8:16
        mov.l   #BLOCK,er4
ca5:    mov.b   @er4+,r0l
        bmi     ca6
        mov.w   r5,r5
        bmi     ca7
        cmp.w   #MSG_MAX,r5
        bhs     cano
        bsr     keep:16
        bra     ca7
ca6:    cmp.b   #0xF0,r0l
        bne     cb1
        sub.w   r5,r5
        bra     ca7
cb1:    cmp.b   #0xF7,r0l
        bne     cano
        mov.w   r5,r5
        bmi     ca7
        bsr     keep:16
        bsr     message:16
        bne     ca8:16                  ; the big memory doesn't answer
cano:   mov.w   #0xFFFF,r5
ca7:    dec.l   #1,er6
        beq     ca8
        cmp.l   #BLOCK+512,er4
        blo     ca5
        bra     ca4
ca8:    mov.l   #BLOCK,er0
        jsr     @CLOSE:24
ca9:    mov.l   @er7+,er6
        mov.l   @er7+,er5
        mov.l   @er7+,er4
        mov.l   @er7+,er3
        mov.l   @er7+,er2
        mov.b   #1,r0l                  ; the two instructions the hook took the place of
        mov.b   r0l,@ATBOOT:32
        rts

; ---- r0l to its place in BUF, r5 one up. Clobbers er1
keep:   mov.w   r5,r1
        extu.l  er1
        mov.b   r0l,@(BUF:32,er1)
        inc.w   #1,r5
        rts

; ---- a message is in BUF, without its F0: r5 bytes with F7. Z clear only if the big memory doesn't answer. Clobbers er0-er3, r5
message:
        cmp.w   #5+12+1,r5              ; the head, 10 bytes packed, F7
        blo     me9:16
        mov.l   @BUF:32,er0
        cmp.l   #0x4221727F,er0
        bne     me9:16
        mov.b   @BUF+4:32,r0l
        cmp.b   #0x4C,r0l
        bne     me9:16
        mov.l   #BUF+5,er0
        mov.l   #BUF,er1                ; unpacked it is shorter, so it never overtakes what is still to be read
        jsr     @UNPACK:24
        mov.w   r0,r5
        cmp.w   #10,r5
        blo     me9:16
        mov.l   #BUF,er1
        mov.w   r5,r2
        mov.w   #0xFFFF,r0
me1:    mov.b   @er1+,r3l
        xor.b   r3l,r0h
        mov.b   #8,r3l
me2:    shll.w  r0
        bcc     me3
        xor.w   #0x1021,r0
me3:    dec.b   r3l
        bne     me2
        dec.w   #1,r2
        bne     me1
        mov.w   r0,r0
        bne     me9:16
        sub.w   #10,r5
        mov.w   @BUF+6:32,r0            ; n and the data there is
        cmp.w   r0,r5
        bne     me9:16
        mov.l   @BUF+2:32,er2           ; er2 = the address
        mov.b   @BUF:32,r0l
        cmp.b   #5,r0l
        beq     me5
        cmp.b   #4,r0l                  ; nothing but these two from a card
        bne     me9:16
        cmp.w   #64,r5
        bne     me9:16
        mov.b   r2l,r0l
        and.b   #0x1F,r0l
        bne     me9:16
        cmp.l   #BANK_W,er2
        bhs     me9:16
        mov.l   er2,er0
        shll.l  er0
        add.l   #BANK,er0
        mov.l   #BUF+8,er1
        mov.w   #32,r2
        jsr     @WRITE:24
        bsr     waitend:16
        bne     me8
        jsr     @FINISH:24
        bra     me9
me5:    cmp.w   #4,r5
        .ifdef  M4
        beq     me6
        cmp.w   #4+15,r5
        .endif
        bne     me9
me6:    cmp.l   #8,er2
        bhs     me9
        .ifdef  M4
        mov.l   er2,@-er7
        mov.l   er2,er1
        bsr     namein:16
        mov.l   @er7+,er2
        .endif
        shll.l  #2,er2
        mov.l   @BUF+8:32,er0           ; op_commit looks at the program and the pieces: a wrong one is dropped there
        mov.l   er0,@(NOTES:32,er2)
        mov.b   #1,r0l
        mov.b   r0l,@NOTED:32
me9:    sub.b   r0l,r0l                 ; Z set
me8:    rts

; ---- from the main loop, while commits wait: all of them, once slot 1 may be lent and no dump runs (as mon_do asks); then the program afresh with HOLD, the
; held place and FX DEPTH as they are now (with M4 a lent program is at full FX DEPTH): put in the memory's place as WRITE does (0x5BE6), and recalled. Clobbers er0, er1
notes:  mov.b   @DUMPING:32,r0l
        bne     no9:16
        mov.b   @SDUMP:32,r0l
        bne     no9:16
        bsr     canload:16
        bne     no9:16
        mov.l   er2,@-er7
        mov.l   er3,@-er7
        mov.l   er4,@-er7
        mov.l   er5,@-er7
        mov.l   er6,@-er7
        sub.b   r0l,r0l
        mov.b   r0l,@NOTED:32
        mov.b   r0l,@TRIED:32
        sub.l   er4,er4
no1:    mov.l   er4,er1
        shll.l  #2,er1
        mov.l   @(NOTES:32,er1),er5
        mov.l   er4,@-er7
        bsr     check:16                ; Z: a program and a number of pieces that there are
        bne     no2
        mov.b   #1,r0l
        mov.b   r0l,@TRIED:32
        bsr     take:16
no2:    mov.l   @er7+,er4
        inc.b   r4l
        cmp.b   #8,r4l
        blo     no1
        mov.b   @TRIED:32,r0l
        beq     no4                     ; slot 1 wasn't touched
        mov.b   @PROGRAM:32,r0l
        mov.b   r0l,@MEMORY:32
        mov.b   @STATE:32,r0h
        sub.b   r0l,r0l
        bld     #1,r0h
        bst     #0,r0l
        mov.b   r0l,@MEMORY+1:32
        mov.w   @HELDX:32,r0
        mov.w   r0,@MEMORY+2:32
        mov.w   @HELDY:32,r0
        mov.w   r0,@MEMORY+4:32
        mov.b   @DEPTH:32,r0l
        mov.b   r0l,@MEMORY+6:32
        jsr     @RECALL:24
        .ifdef  M4
        jsr     @REDRAW:24              ; stock drew the display and the lights before the names were there; a recall doesn't draw
        .endif
no4:    mov.l   @er7+,er6
        mov.l   @er7+,er5
        mov.l   @er7+,er4
        mov.l   @er7+,er3
        mov.l   @er7+,er2
no9:    rts

; ---- e5 = program, pieces: Z set if there are such. Clobbers r0
check:  mov.w   e5,r0
        cmp.b   #150,r0h
        bhs     ch8
        and.b   #0x7F,r0l
        beq     ch8
        cmp.b   #PIECES,r0l
        bhi     ch8
        sub.b   r0l,r0l
        rts
ch8:    mov.b   #1,r0l
        rts
