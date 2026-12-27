; What a lent program is called, and how loud it starts (firmware 1.04-M4; included by fx.s when M4 is defined).
;
; Korg has two names for a program. The display's word comes from one table, read in one place (0xA5A0). The one that runs over the pad's lights is the
; start of the program's record, which stock unpacks into RAM; a lent program has another's record, so its name is put right there.
; A PROGRAM MEMORY button brings its own FX DEPTH back. Under a lent program that is full, whatever is stored: the setting was made for Korg's effect.
; Nothing stored is changed, and the slider works as ever.

NAMES   = 0xFFE930      ; 8 x 16: the display's 4 characters, their dots, 10 characters for the lights, 0. First byte of either name 0 = none
WORDS   = 0x267D2       ; Korg's words for the display, 5 bytes each
LONG    = 0xFFBB80      ; the name in the record in RAM: up to 10 characters, line feed, 0; what follows at +12 is something else
REDRAW  = 0x704A        ; draws the program's word and name, as a program change ends. Clobbers any register
SLOTS   = 0xC3A8        ; what stock calls once the record is there

; ---- a commit's data is in BUF: er1 = place, r5 = its length. The names of that place, or none. Clobbers er0-er3
namein: shll.l  #2,er1
        shll.l  #2,er1
        add.l   #NAMES,er1
        sub.b   r0l,r0l
        mov.b   r0l,@er1
        mov.b   r0l,@(5,er1)
        cmp.w   #4+15,r5
        bne     ni9
        mov.l   #BUF+12,er2
        mov.b   #4,r3l
ni1:    mov.b   @er2+,r0l               ; any byte does no harm: a character the display can't draw leaves the old one standing
        mov.b   r0l,@er1
        adds    #1,er1
        dec.b   r3l
        bne     ni1
        mov.b   @er2+,r0l
        and.b   #0x0F,r0l               ; the dots; bit 7 would set off something else
        mov.b   r0l,@er1
        adds    #1,er1
        mov.b   #10,r3l
ni2:    mov.b   @er2+,r0l               ; the lights' code draws 0x20 to 0x7E; anything else ends the name
        cmp.b   #0x20,r0l
        blo     ni3
        cmp.b   #0x7F,r0l
        bhs     ni3
        mov.b   r0l,@er1
        adds    #1,er1
        dec.b   r3l
        bne     ni2
ni3:    sub.b   r0l,r0l
        mov.b   r0l,@er1
ni9:    rts

; ---- in place of 0xA5A0's address: r0l = program -> er1 = a table of words and r0l = which. Stock has er0 and er1 saved and brings them back
fx_name:
        mov.w   r0,@-er7
        mov.b   r0l,r1l
        bsr     find:16
        beq     na1
        shll.l  #2,er1
        shll.l  #2,er1
        add.l   #NAMES,er1
        mov.b   @er1,r0l
        beq     na1
        adds    #2,er7
        sub.b   r0l,r0l
        rts
na1:    mov.w   @er7+,r0
        mov.l   #WORDS,er1
        rts

; ---- in place of 0x743C's call: the record is in RAM. Clobbers r0, as what it goes on to does
fx_long:
        mov.l   er1,@-er7
        mov.l   er2,@-er7
        mov.b   @PROGRAM:32,r1l
        bsr     find:16
        beq     fl9
        shll.l  #2,er1
        shll.l  #2,er1
        add.l   #NAMES+5,er1
        mov.b   @er1,r0l
        bne     fl1
        mov.l   #unnamed,er1
fl1:    mov.l   #LONG,er2
fl2:    mov.b   @er1+,r0l
        beq     fl3
        mov.b   r0l,@er2
        adds    #1,er2
        bra     fl2
fl3:    mov.b   #0x0A,r0l
        mov.b   r0l,@er2
        adds    #1,er2
        sub.b   r0l,r0l
        mov.b   r0l,@er2
fl9:    mov.l   @er7+,er2
        mov.l   @er7+,er1
        jmp     @SLOTS:24

; ---- in place of 0x76F2's load, in the recall of a program memory: r0l = the FX DEPTH it brings
fx_depth:
        mov.l   er1,@-er7
        mov.b   @PROGRAM:32,r1l
        bsr     find:16
        beq     fd1
        mov.l   @er7+,er1
        mov.b   #127,r0l
        rts
fd1:    mov.l   @er7+,er1
        mov.b   @MEMORY+6:32,r0l
        rts

unnamed: .asciz "New effect"
        .align  1
