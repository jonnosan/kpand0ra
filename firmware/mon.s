; KP3+ SysEx add-on, firmware 1.04-M4 (build.py puts it in Korg's stock 1.04). H8S/2215, advanced mode, linked at 0x3EAB0
; in the free end of the flash. How it is installed: README.md. **M4 has not been on a KP3+**; what it shares with M3 has, since 27 Dec 2026.
;
; Request  F0 42 21 72 7F 4C <7-in-8: op, seq, address (4), n (2), data, CRC (2)> F7
; Reply    F0 42 21 72 7F 4C <op+0x40> <seq> <address, 5 x 7 bits, LSB first> <n, 3 x 7 bits> <7-in-8 data> F7
; Refusal  op 0x7F, n = the code: 1 unknown op, 2 bad length, 3 address refused
; Every branch to a named label is the :16 form: GNU as wraps an 8-bit one out of reach without a word (build.py checks).
; The CRC (CRC-16/CCITT, start 0xFFFF, high byte first) covers op to data. It is needed: stock never clears its collector
; after a cut-off message, so the next message is added to the old one. 0x4C is two bits or more from every stock
; sub-command (0x60 was one bit from 0x70, which restarts the DSP).
; Dropped with no reply: under 10 bytes, a wrong CRC, a stock dump running or just ended, a reply still going out, or a
; called routine that hasn't returned. Silence doesn't prove a poke or call wasn't done: its reply can be lost.

        .h8300s
        .section .text

; stock routines and variables (1.04)
SUB73   = 0x12550       ; sub-command 0x73's start
DROP    = 0x122F4       ; an unknown sub-command: give the message up
COLLECT = 0x1233C       ; e0 = -1 (until F7), er1 = handler, er2 = 0: collect the payload, then jump to er1
DONE    = 0x12306       ; a handler's end: collector idle, r0l = 1. NOT any path with r0l = 0: the parser would then
                        ; call 0x3FA6, which clears the reply (TXKIND)
UNPACK  = 0x4192        ; er0 = from, er1 = to (may be the same), up to F7; er0 = the count
TXRESET = 0x4688        ; dump sender: packer and packet state; clobbers er0
BUF     = 0xFFC6EC      ; the collector's buffer, 0x80 bytes
TXKIND  = 0xFFDFA7      ; 0 = sender idle; bit 7 = to USB; bit 3 must be 0
TXHEAD  = 0xFFDFCC      ; raw bytes first: pointer, and TXHLEN
TXHLEN  = 0xFFDFD8
TXBODY  = 0xFFDFD0      ; then packed bytes: pointer, and TXBLEN
TXBLEN  = 0xFFDFDA
DUMPING = 0xFFDF05      ; not 0: "transfer mode", a stock dump running or ended under 0.6 s ago
SDUMP   = 0xFFE7D9      ; not 0: a stock sample dump, which leaves TXKIND at 0
USB_UP  = 0x114E0       ; r0l = 1 if USB is up; clobbers nothing else
MIDIFL  = 0xFFFFC6      ; bit 2: the message being parsed came by USB

; our RAM, 0xFFE8A0 up (zeroed at start-up)
HEAD    = 0xFFE8A0      ; 16 bytes: the reply's header
RESULT  = 0xFFE8B0      ; 4: er0 from a call
KIND    = 0xFFE8B4      ; 1: TXKIND for this reply
INCALL  = 0xFFE8B5      ; 1: not 0 while a called routine runs

FLASH_END = 0x40000
RAM     = 0xFFB000
RAM_END = 0xFFEFC0
POKE_END = 0xFFEB00      ; above it is the live stack (static worst case: down to about 0xFFEC12)
IO      = 0xFFF800      ; on-chip registers and the 64 bytes of RAM at 0xFFFFC0
CALL_LO = 0x2000        ; below it: the update loader and its flash routines
PEEK_MAX = 1024
POKE_MAX = 96
NAME_LEN = 6            ; build.py checks it (the assembler gets name_end-name wrong)
REPLY   = 0x14            ; our own TXKIND: not 0, bits 3 and 7 clear, and not stock's 0x10 (0x94 = ours, to USB)

        .global mon_sub
        .global mon_do

; ---- jumped to from 0x12334: r0l = the sub-command, not 0x59, 0x70, 0x71 or 0x72
mon_sub:
        cmp.b   #0x4C,r0l
        beq     l2
        cmp.b   #0x73,r0l
        beq     l1
        jmp     @DROP:24
l1:     jmp     @SUB73:24
l2:     mov.w   #0xFFFF,e0
        mov.l   #mon_do,er1
        sub.l   er2,er2
        jmp     @COLLECT:24

; ---- the payload is in, r1 = its length with F7. er0-er3 are free here; er4-er6 are the parser's callers'
mon_do:
        mov.b   @INCALL:32,r0l          ; the called routine runs the MIDI parser: nothing of ours inside a call
        bne     drop
        mov.b   @DUMPING:32,r0l
        bne     drop
        mov.b   @SDUMP:32,r0l
        bne     drop
        mov.b   @TXKIND:32,r0l
        beq     free
        cmp.b   #REPLY+0x80,r0l         ; a reply of ours to USB, stuck because USB went away?
        bne     drop
        jsr     @USB_UP:24
        mov.b   r0l,r0l
        bne     drop                    ; no, it is still going out
        mov.b   r0l,@TXKIND:32          ; yes: give it up
        bra     free
drop:   jmp     @DONE:24
free:   mov.l   er4,@-er7
        mov.l   er5,@-er7
        mov.l   er6,@-er7
        mov.l   #BUF,er0
        mov.l   er0,er1
        jsr     @UNPACK:24
        mov.w   r0,r5                   ; r5 = bytes received
        cmp.w   #10,r5
        blo     quit:16
        mov.l   #BUF,er1
        mov.w   r5,r2
        mov.w   #0xFFFF,r0
crc1:   mov.b   @er1+,r3l
        xor.b   r3l,r0h
        mov.b   #8,r3l
crc2:   shll.w  r0
        bcc     crc3
        xor.w   #0x1021,r0
crc3:   dec.b   r3l
        bne     crc2
        dec.w   #1,r2
        bne     crc1
        mov.w   r0,r0                   ; the CRC of all of it, its own CRC included, is 0
        bne     quit:16
        sub.w   #10,r5                  ; r5 = bytes of data

        mov.b   #REPLY,r0l              ; answer the way it came; read it now, a call may change it
        mov.b   @MIDIFL:32,r0h
        btst    #2,r0h
        beq     l4
        bset    #7,r0l
l4:     mov.b   r0l,@KIND:32

        ; the header, all of it before any op: a call may use the collector's buffer
        mov.l   #HEAD,er2
        mov.l   #0xF0422172,er0
        mov.l   er0,@er2
        mov.w   #0x7F4C,r0
        mov.w   r0,@(4,er2)
        mov.b   @BUF:32,r3l             ; r3l = op
        mov.b   r3l,r0l
        and.b   #0x3F,r0l
        or.b    #0x40,r0l
        mov.b   r0l,@(6,er2)
        mov.b   @BUF+1:32,r0l
        and.b   #0x7F,r0l
        mov.b   r0l,@(7,er2)
        mov.l   @BUF+2:32,er4           ; er4 = the address
        mov.l   er4,er0
        add.l   #8,er2
        mov.b   #5,r1l
        bsr     septets:16
        sub.l   er6,er6
        mov.w   @BUF+6:32,r6            ; er6 = n
        mov.l   er6,er0
        bsr     put_n:16

        cmp.b   #1,r3l
        beq     op_peek:16
        cmp.b   #2,r3l
        beq     op_poke:16
        cmp.b   #3,r3l
        beq     op_call:16
        .ifdef  M2
        cmp.b   #4,r3l
        beq     op_store:16
        cmp.b   #5,r3l
        beq     op_commit:16
        cmp.b   #6,r3l
        beq     op_forget:16
        .endif
        mov.b   r3l,r3l
        bne     bad_op:16

op_ping:
        mov.w   r5,r5
        bne     bad_len:16
        mov.l   #name,er4
        mov.l   #NAME_LEN,er0
        mov.l   er0,er6
        bsr     put_n:16
        bra     reply:16

op_peek:
        mov.w   r5,r5
        bne     bad_len:16
        cmp.w   #PEEK_MAX,r6
        bhi     bad_len:16
        mov.w   r6,r6
        beq     bad_len:16
        mov.l   er4,er0
        add.l   er6,er0                 ; er0 = the end. No carry can be missed: er4 >= 0x1000000 is refused below
        cmp.l   #0x1000000,er4
        bhs     bad_addr:16
        cmp.l   #FLASH_END,er0
        bls     reply:16
        cmp.l   #RAM,er4
        blo     bad_addr:16
        cmp.l   #RAM_END,er0
        bls     reply:16
        cmp.l   #IO,er4
        blo     bad_addr:16
        cmp.l   #0x1000000,er0
        bhi     bad_addr:16
        bra     reply:16

op_poke:
        cmp.w   r6,r5                   ; exactly n bytes of data
        bne     bad_len:16
        cmp.w   #POKE_MAX,r6
        bhi     bad_len:16
        mov.w   r6,r6
        beq     bad_len:16
        cmp.l   #RAM,er4
        blo     bad_addr:16
        cmp.l   #POKE_END,er4
        bhs     bad_addr:16
        mov.l   er4,er0
        add.l   er6,er0
        cmp.l   #POKE_END,er0
        bhi     bad_addr:16
        mov.l   #BUF+8,er1
        mov.l   er4,er2
        mov.w   r6,r3
l5:     mov.b   @er1+,r0l
        mov.b   r0l,@er2
        adds    #1,er2
        dec.w   #1,r3
        bne     l5
        bra     reply                   ; the body is the memory itself, read back as it is sent

; ---- send: er4 = the body, r6 = its length
reply:  mov.b   @TXKIND:32,r0l          ; a call may have started a dump of its own
        bne     quit:16
        mov.l   er4,@TXBODY:32
        mov.w   r6,@TXBLEN:32
        mov.l   #HEAD,er0
        mov.l   er0,@TXHEAD:32
        mov.w   #16,r0
        mov.w   r0,@TXHLEN:32
        jsr     @TXRESET:24
        mov.b   @KIND:32,r0l
        mov.b   r0l,@TXKIND:32          ; last: this starts it
quit:   mov.l   @er7+,er6
        mov.l   @er7+,er5
        mov.l   @er7+,er4
        jmp     @DONE:24

bad_op:   mov.b #1,r0l
        bra     refuse:16
bad_len:  mov.b #2,r0l
        bra     refuse:16
bad_addr: mov.b #3,r0l
refuse: extu.w  r0
        extu.l  er0
        bsr     put_n:16
        mov.b   #0x7F,r0l
        mov.b   r0l,@HEAD+6:32
        sub.l   er6,er6
        bra     reply:16

op_call:
        cmp.w   r6,r5
        bne     bad_len:16
        cmp.w   #12,r6
        bhi     bad_len:16
        mov.b   r6l,r0l
        and.b   #3,r0l
        bne     bad_len:16
        btst    #0,r4l
        bne     bad_addr:16
        cmp.l   #CALL_LO,er4
        blo     bad_addr:16
        cmp.l   #FLASH_END,er4
        blo     l6
        cmp.l   #RAM,er4
        blo     bad_addr:16
        cmp.l   #RAM_END,er4
        bhs     bad_addr:16
l6:     mov.l   #BUF+8,er3              ; registers not given are 0
        sub.l   er0,er0
        sub.l   er1,er1
        sub.l   er2,er2
        mov.w   r6,r6
        beq     l7
        mov.l   @er3,er0
        cmp.b   #4,r6l
        beq     l7
        mov.l   @(4,er3),er1
        cmp.b   #8,r6l
        beq     l7
        mov.l   @(8,er3),er2
l7:     mov.b   #1,r3l
        mov.b   r3l,@INCALL:32
        jsr     @er4
        sub.b   r3l,r3l
        mov.b   r3l,@INCALL:32
        mov.l   er0,@RESULT:32
        mov.l   #4,er0
        mov.l   er0,er6
        bsr     put_n:16
        mov.l   #RESULT,er4
        bra     reply:16

; ---- er0's low bits as 7-bit bytes, LSB first: r1l of them from er2 up. Clobbers er0, er2, r1
put_n:  mov.l   #HEAD+13,er2
        mov.b   #3,r1l
septets:
        mov.b   r0l,r1h
        and.b   #0x7F,r1h
        mov.b   r1h,@er2
        adds    #1,er2
        shlr.l  #2,er0
        shlr.l  #2,er0
        shlr.l  #2,er0
        shlr.l  er0
        dec.b   r1l
        bne     septets:16
        rts

        .ifdef  M4
name:   .ascii  "KP3+M4"
        .else
        .ifdef  M3
name:   .ascii  "KP3+M3"
        .else
        .ifdef  M2
name:   .ascii  "KP3+M2"
        .else
name:   .ascii  "KP3+M1"
        .endif
        .endif
        .endif
name_end:
        .align  1
        .ifdef  M2
        .include "fx.s"
        .include "starter.inc"          ; the effects chip's part, assembled already
        .endif
