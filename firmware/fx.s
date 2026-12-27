; Effects in the big memory (included by mon.s when M2 is defined; with M3 also card.s, effects from the SD card). What it does: README.md.
;
; op 4 store    address = word offset in the bank, a multiple of 32; data = 64 bytes. The place it falls in is empty from then on
; op 5 commit   address = place 0-7; data = program 0-149, pieces of 32 words 1-30 (+ 0x80: the effect keeps its own tail), CRC-16 (2) of those pieces as they are in the bank
;               with M4 the data may go on with the effect's names, 15 bytes more: 4 characters and their dots for the display (bits 3 to 0, left to right),
;               10 characters for the pad's lights, filled up with 0. Without them: Korg's word on the display, "New effect" on the lights
; op 6 forget   no data: every place is empty; stock again from the next program change
; 5 and 6 answer with the table: 8 bytes, program + 1 or 0. Refusals 4 = the unit is busy with slot 1, 5 = no end or a wrong CRC.
; Each of them lends slot 1 and gives it back before it answers, so nothing is left half-way between two messages.

LEND_W  = 0xBEE6        ; all slots off; Korg's sample transfer into slot 1, set to write
LEND_R  = 0xBEEE        ; the same, set to read
GIVE    = 0xBFC4        ; load slot 1's own effect again, slots on
WRITE   = 0x2D72        ; er0 = byte address in the big memory, er1 = from, r2 = words
FETCH   = 0x2CE0        ; er0 = byte address, r1 = words: into the DSP's own staging place
TAKE    = 0x2D0A        ; er0 = to, r1 = words: out of the staging place. WAITS WITHOUT A LIMIT: only after ISDONE
ISDONE  = 0x2D50        ; r0 = 1 when the transfer has ended
FINISH  = 0x2E28        ; slot 1's program off. Waits as TAKE does
LOADER  = 0x2F46        ; r0l = slot, er1 / er2 = descriptors of code / data; r0l = 1 if well
POKE    = 0x2776        ; r0 = value, r1 = DSP word
RECORDS = 0x2CCDA       ; 150 pointers to the programs' records
PROGRAM = 0xFFE096
CARDUSE = 0xFFD625      ; not 0: the card or USB is at work
SLOT1BY = 0xFFE83E      ; not 0: start-up or a card menu has slot 1
HOSTP   = 0xFFFFC4      ; bits 0 and 1: the DSP is up and may be talked to
BANK    = 0x7E8000*2    ; byte address: above the kernel's echo ring
BANK_W  = 0x2000        ; words: 8 places of 0x400
SLICE   = 104           ; the program whose record a lent one gets
PIECES  = 30

TAB     = 0xFFE8B6      ; 8: program + 1
CNT     = 0xFFE8BE      ; 8: pieces; bit 7: its own tail
PIECE   = 0xFFE8C8      ; 64
SEEN    = 0xFFE908      ; 3 words: pad X, pad Y, BPM x 10 as last given to a lent effect

SELECT  = 0x7446        ; r0l = program: what a received program change jumps to, from the same parser: loads all slots, lights, display
SELECTOK = 0x74D6       ; Z and r0l = 0: a received program change would be taken (not in WRITE or on a sampling page, slot 1 not lent)
RELEASE = 0xFFBC80      ; two bytes a program: FX RELEASE on, depth
PADXY   = 0xFFE209      ; X, Y 0-127 as received or touched; 0xFF = not known: both when the pad is up, one when only the other came by CC
BPM10   = 0xFFE4B6
FRAMES  = 28800000      ; 48,000 x 60 x 10: / BPM x 10 = frames in a beat

; ---- may slot 1 be lent and the program loaded afresh? Z = yes. Clobbers r0l
canload:
        jsr     @SELECTOK:24
        bne     cl1
; ---- is slot 1 free to be lent? Z = yes. Clobbers r0l
canlend:
        mov.b   @HOSTP:32,r0l
        and.b   #3,r0l
        cmp.b   #3,r0l
        bne     cl1
        mov.b   @CARDUSE:32,r0l
        bne     cl1
        mov.b   @SLOT1BY:32,r0l
cl1:    rts

; ---- wait for the transfer, but not for ever: Z = it ended. Clobbers er0, er1
waitend:
        mov.l   er2,@-er7
        mov.w   #0x4000,r2
we1:    jsr     @ISDONE:24
        cmp.w   #1,r0
        beq     we2
        dec.w   #1,r2
        bne     we1
        cmp.w   #1,r0                   ; here never: Z clear
we2:    mov.l   @er7+,er2
        cmp.w   #1,r0
        rts

op_store:
        cmp.w   #64,r5
        bne     bad_len:16
        cmp.w   r6,r5
        bne     bad_len:16
        mov.b   r4l,r0l
        and.b   #0x1F,r0l
        bne     bad_addr:16
        cmp.l   #BANK_W,er4
        bhs     bad_addr:16
        bsr     canload:16
        bne     bad_busy:16
        mov.l   #BUF+8,er1              ; out of the collector's way first
        mov.l   #PIECE,er2
        mov.b   #32,r3l
st1:    mov.w   @er1+,r0
        mov.w   r0,@er2
        adds    #2,er2
        dec.b   r3l
        bne     st1
        mov.l   er4,er1                 ; the place it falls in is no longer whole
        mov.b   r1h,r1l
        shlr.b  #2,r1l
        extu.w  r1
        extu.l  er1
        sub.b   r0l,r0l
        mov.b   r0l,@(TAB:32,er1)
        jsr     @LEND_W:24
        mov.l   er4,er0
        shll.l  er0
        add.l   #BANK,er0
        mov.l   #PIECE,er1
        mov.w   #32,r2
        jsr     @WRITE:24
        bsr     waitend:16
        bne     st2
        jsr     @FINISH:24
        jsr     @GIVE:24
        mov.l   #PIECE,er4              ; answers with nothing but its length: 0
        sub.l   er6,er6
        mov.l   er6,er0
        bsr     put_n:16
        bra     reply:16
st2:    jsr     @GIVE:24
        bra     bad_end:16

op_commit:
        cmp.w   #4,r5
        .ifdef  M4
        beq     cm1
        cmp.w   #4+15,r5
        .endif
        bne     bad_len:16
cm1:
        cmp.w   r6,r5
        bne     bad_len:16
        cmp.l   #8,er4
        bhs     bad_addr:16
        mov.b   @BUF+8:32,r0l
        cmp.b   #150,r0l
        bhs     bad_addr:16
        mov.b   @BUF+9:32,r0h
        and.b   #0x7F,r0h
        beq     bad_len:16
        cmp.b   #PIECES,r0h
        bhi     bad_len:16
        bsr     canload:16
        bne     bad_busy:16
        .ifdef  M4
        mov.l   er4,er1
        bsr     namein:16
        .endif
        mov.l   @BUF+8:32,er5
        .ifdef  M3
        bsr     take:16
        bne     bad_end:16
        bra     again:16

; ---- er4 = place, e5 = program, pieces; r5 = the CRC it should have: the place is in use, Z set; or empty, Z clear. Clobbers er0-er6
take:
        .endif
        sub.b   r0l,r0l
        mov.b   r0l,@(TAB:32,er4)
        jsr     @LEND_R:24
        mov.l   er4,er6                 ; er6 = byte address of the place
        shll.l  #2,er6
        shll.l  #2,er6
        shll.l  #2,er6
        shll.l  #2,er6
        shll.l  #2,er6
        shll.l  er6
        add.l   #BANK,er6
        mov.w   e5,r3                   ; r3l = pieces left
        and.b   #0x7F,r3l
        mov.w   #0xFFFF,e3              ; e3 = the CRC so far
co1:    mov.l   er6,er0
        mov.w   #32,r1
        jsr     @FETCH:24
        bsr     waitend:16
        .ifdef  M3
        bne     ta8:16
        .else
        bne     st2:16
        .endif
        mov.l   #PIECE,er0
        mov.w   #32,r1
        jsr     @TAKE:24
        mov.w   e3,r0
        mov.l   #PIECE,er1
        mov.b   #64,r2l
co2:    mov.b   @er1+,r2h
        xor.b   r2h,r0h
        mov.b   #8,r2h
co3:    shll.w  r0
        bcc     co4
        xor.w   #0x1021,r0
co4:    dec.b   r2h
        bne     co3
        dec.b   r2l
        bne     co2
        mov.w   r0,e3
        add.l   #64,er6
        dec.b   r3l
        bne     co1:16
        mov.l   er3,@-er7
        mov.l   er4,@-er7
        mov.l   er5,@-er7
        jsr     @GIVE:24
        mov.l   @er7+,er5
        mov.l   @er7+,er4
        mov.l   @er7+,er3
        cmp.w   r5,e3
        .ifdef  M3
        bne     ta9:16
        .else
        bne     bad_end:16
        .endif
        mov.w   e5,r0                   ; r0h = program, r0l = pieces
        inc.b   r0h
        sub.l   er1,er1                 ; no other place may have this program
co5:    mov.b   @(TAB:32,er1),r2l
        cmp.b   r2l,r0h
        bne     co6
        sub.b   r2l,r2l
        mov.b   r2l,@(TAB:32,er1)
co6:    inc.b   r1l
        cmp.b   #8,r1l
        blo     co5
        mov.b   r0l,@(CNT:32,er4)
        mov.b   r0h,@(TAB:32,er4)       ; last: from now on it is there
        .ifdef  M3
        sub.b   r0l,r0l
        rts
ta8:    jsr     @GIVE:24
ta9:    mov.b   #1,r0l
        rts
        .else
        bra     again
        .endif

op_forget:
        mov.w   r5,r5
        bne     bad_len:16
        sub.l   er0,er0
        mov.l   er0,@TAB:32
        mov.l   er0,@TAB+4:32
        .ifdef  M3
        mov.b   r0l,@NOTED:32           ; nor any that still waits
        .endif
        bsr     canload:16
        bne     table
again:  mov.b   @PROGRAM:32,r0l         ; the program afresh: GIVE brings back a type's own values, not all of the program's, and a lent
        jsr     @SELECT:24              ; program gets its new effect only so
table:  mov.l   #TAB,er4
        mov.l   #8,er0
        mov.l   er0,er6
        bsr     put_n:16
        bra     reply:16

bad_busy: mov.b #4,r0l
        bra     refuse:16
bad_end: mov.b  #5,r0l
        bra     refuse:16

; ---- r1l = program: er1 = its place and Z clear, or Z set: not in the table. Clobbers r0
find:   mov.b   r1l,r0h
        inc.b   r0h
        sub.l   er1,er1
fi1:    mov.b   @(TAB:32,er1),r0l
        cmp.b   r0h,r0l
        beq     fi2
        inc.b   r1l
        cmp.b   #8,r1l
        blo     fi1
        sub.b   r0l,r0l                 ; Z set
        rts
fi2:    mov.b   r0h,r0h                 ; program + 1 is never 0: Z clear
        rts

; ---- in place of 0x7426's load: er0 = program x 4 -> er0 = its record. er1 may be used (stock sets it next)
fx_record:
        mov.l   er0,@-er7
        mov.l   er0,er1
        shlr.l  #2,er1
        bsr     find:16
        beq     re1
        mov.l   @er7+,er0
        mov.l   @RECORDS+4*SLICE:32,er0
        rts
re1:    mov.l   @er7+,er0
        mov.l   @(RECORDS:32,er0),er0
        rts

; ---- in place of the looper's own call of LOADER (0x1ADB8): r0l = slot, er1 / er2 = its blocks. r0l = 1 if well
; A lent program always has it in slot 1. What the five words are is seen in starter.inc's listing; the slot is still off here.
fx_load:
        cmp.b   #1,r0l
        bne     lo1
        mov.l   er1,@-er7
        mov.b   @PROGRAM:32,r1l
        bsr     find:16
        bne     lo2
        mov.l   @er7+,er1
        mov.b   #1,r0l
lo1:    jmp     @LOADER:24
lo2:    adds    #4,er7
        mov.l   er1,@-er7               ; the place
        mov.l   #starter,er1
        mov.b   #1,r0l
        jsr     @LOADER:24
        mov.l   @er7+,er1
        mov.b   r0l,r0l
        beq     lo3
        mov.l   er1,@-er7
        mov.b   @(CNT:32,er1),r0l
        and.b   #0x7F,r0l
        inc.b   r0l
        extu.w  r0
        mov.w   #0x8F8,r1
        jsr     @POKE:24
        mov.w   #0x7E,r0                ; BANK / 2 + place x 0x400: no carry
        mov.w   #0x8FA,r1
        jsr     @POKE:24
        mov.l   @er7+,er1
        mov.b   r1l,r0h
        shll.b  #2,r0h
        add.b   #0x80,r0h
        sub.b   r0l,r0l
        mov.w   #0x8FB,r1
        jsr     @POKE:24
        mov.w   #0x3040,r0
        mov.w   #0x8FC,r1
        jsr     @POKE:24
        mov.l   #0xFFFFFFFF,er0         ; nothing given yet
        mov.l   er0,@SEEN:32
        mov.w   r0,@SEEN+4:32
        bsr     give_now:16
        mov.b   #1,r0l
lo3:    rts

; ---- in place of 0xCDDC's load, when the pad is let go: er1 = program x 2 -> r0l and Z: 0 = FX RELEASE is off, so nothing is poked and the effect's
; own tail goes on. Stock's answer but for a lent effect that keeps its tail. er0, er1 may be used (stock sets them next)
fx_tail:
        mov.b   @(RELEASE:32,er1),r0l
        beq     ft2
        mov.b   @PROGRAM:32,r1l
        bsr     find:16
        beq     ft1
        mov.b   @(CNT:32,er1),r0l
        bmi     ft3
ft1:    mov.b   #1,r0l
ft2:    rts
ft3:    sub.b   r0l,r0l
        rts

; ---- in place of the main loop's last call (0x23FE, 0x1072C): a lent effect gets the pad's position and the tempo when they change:
; DSP words 0x8F0 X, 0x8F1 Y, 0x8F2 BPM x 10, 0x8F4 and 0x8F5 frames in a beat. X and Y stay as they are while they are not known
fx_pad:
        .ifdef  M3
        mov.b   @NOTED:32,r0l
        beq     fp0
        bsr     notes:16
fp0:
        .endif
        mov.b   @PROGRAM:32,r1l
        bsr     find:16
        beq     fp1
        bsr     canlend:16
        bne     fp1
        bsr     give_now:16
fp1:    jmp     @0x1072C:24

; Clobbers er0, er1
give_now:
        mov.l   er2,@-er7
        mov.b   @PADXY:32,r0l           ; an odd address: a byte at a time
        bmi     gn1
        extu.w  r0
        mov.w   @SEEN:32,r1
        cmp.w   r1,r0
        beq     gn1
        mov.w   r0,@SEEN:32
        mov.w   #0x8F0,r1
        jsr     @POKE:24
gn1:    mov.b   @PADXY+1:32,r0l
        bmi     gn2
        extu.w  r0
        mov.w   @SEEN+2:32,r1
        cmp.w   r1,r0
        beq     gn2
        mov.w   r0,@SEEN+2:32
        mov.w   #0x8F1,r1
        jsr     @POKE:24
gn2:    mov.w   @BPM10:32,r2
        beq     gn3
        mov.w   @SEEN+4:32,r1
        cmp.w   r1,r2
        beq     gn3
        mov.w   r2,@SEEN+4:32
        mov.w   r2,r0
        mov.w   #0x8F2,r1
        jsr     @POKE:24
        mov.l   #FRAMES/0x10000,er0     ; two steps, as the answer may need more than 16 bits
        divxu.w r2,er0
        mov.w   e0,e1                   ; the rest goes above the low half
        mov.w   #FRAMES%0x10000,r1
        divxu.w r2,er1
        mov.w   r1,@-er7
        mov.w   #0x8F4,r1
        jsr     @POKE:24
        mov.w   @er7+,r0
        mov.w   #0x8F5,r1
        jsr     @POKE:24
gn3:    mov.l   @er7+,er2
        rts

        .ifdef  M3
        .include "card.s"
        .endif
        .ifdef  M4
        .include "names.s"
        .endif
        .align  1
starter: .long  code55                  ; a descriptor as LOADER takes it: address, words
        .word   64
code55:
