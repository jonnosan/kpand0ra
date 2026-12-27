; The starter: a small program for the effects chip (TMS320VC5501). It stands in the slot's place, fetches our effect from the big memory,
; 32 words a frame, clears its state and then runs it. Our own code. Its listing (byte address, bytes, instruction):
;
;   000000  A44D00F8       mov *ar2(0x00F8), t0
;   000004  6D040078       bcc effect, t0 == 0
;   000008  4214           sub 0x1, t0
;   00000A  C44D00F8       mov t0, *ar2(0x00F8)
;   00000E  04041E         bcc zero, t0 == 0
;   000011  ED4DCF00FA     mov dbl(*ar2(0x00FA)), xar4
;   000016  AD4D00FC       mov *ar2(0x00FC), ar5
;   00001A  4C1F           rpt 0x1F
;   00001C  808694         mov *ar4+, *ar5+
;   00001F  CC4D00FB       mov ar4, *ar2(0x00FB)
;   000023  CD4D00FC       mov ar5, *ar2(0x00FC)
;   000027  EC31CE000000   amar *(0x000000), xar4
;   00002D  4804           ret
;   00002F  EC6DCE0040     amar *ar3(0x0040), xar4
;   000034  4CBF           rpt 0xBF
;   000036  E68300         mov 0x00, *ar4+
;   000039  4804           ret
;   000080  4804           ret
;   the rest up to 0x3040 is nop
        .word   0xa44d, 0x00f8, 0x6d04, 0x0078, 0x4214, 0xc44d, 0x00f8, 0x0404
        .word   0x1eed, 0x4dcf, 0x00fa, 0xad4d, 0x00fc, 0x4c1f, 0x8086, 0x94cc
        .word   0x4d00, 0xfbcd, 0x4d00, 0xfcec, 0x31ce, 0x0000, 0x0048, 0x04ec
        .word   0x6dce, 0x0040, 0x4cbf, 0xe683, 0x0048, 0x0420, 0x2020, 0x2020
        .word   0x2020, 0x2020, 0x2020, 0x2020, 0x2020, 0x2020, 0x2020, 0x2020
        .word   0x2020, 0x2020, 0x2020, 0x2020, 0x2020, 0x2020, 0x2020, 0x2020
        .word   0x2020, 0x2020, 0x2020, 0x2020, 0x2020, 0x2020, 0x2020, 0x2020
        .word   0x2020, 0x2020, 0x2020, 0x2020, 0x2020, 0x2020, 0x2020, 0x2020
