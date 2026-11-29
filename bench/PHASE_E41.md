# E.4.1a–f: multi-image structural robustness (bench only)

Base: E.3.1, main b9e31261ea6279bfc27d1055f0328fef403ed5a1.

- a: bounded multi-window scanline hashes; require a decisive spatial offset and aligned physical message evidence. Preserve unresolved seams; never deduplicate by timestamp or text alone. No raw screenshot retained in queue records.
- b: independent clock crop, observed complete date/time pairs, neighbor sequence as a selector/veto only. Keep uncertainty when evidence conflicts; never generate an unobserved clock.
- c: bounded recovery (up to eight first-body strips) beneath timed headers, geometry-protected short signs, and body ownership. Eligible text rows count against the existing 60-row cap.
- d: mention highlight versus visible reply connector; muted reply continuation. Keep existing reply-name evidence.
- e: white or colored name strips with avatar/gray clock geometry, badge separation, observed forwarded label and rail, and graphic rejection. No guessed name expansion or source author.
- f: isolated-name evidence and existing exact glyph linkage; no dictionary or fuzzy account identity.

Validation: synthetic tests exercise positive and negative seams, clocks, short text, mention/reply, forwarded label and badge geometry. Private local five-image probe confirms four spatial offsets, two previously missing first-body ROIs, and the two mention chips and three sampled reply rails. This is not an end-to-end OCR/accuracy measurement. Real screenshot bytes, OCR text and names are not in this repository. Safari full-queue regression remains required. Existing OCR engines unchanged; extra crop OCR may increase runtime.
