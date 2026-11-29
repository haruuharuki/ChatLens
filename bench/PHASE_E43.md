# E.4.3a–d — partial seam recovery and structural guards (bench only)

Base: main f1066b002d24b21d3652199bf1bfd122e9e6530f.

- a: independently count decisive pixel offsets; retain the existing conservative offset gate. A valid anchor can merge even if other entries remain unmatched. Report full/partial/unresolved seams separately, with explicit review marker for partial seams.
- b: line matching uses observed alternate OCR readings at supported physical coordinates; reconcile orphan rows against the whole overlap. Preserve unmatched visible entries rather than silently discarding them. A header-only anchor requires corroborated observed identity/clock and local pixel support. Conflicting confident names remain a veto. No text-only deduplication.
- c: use text-column white ink for short-line crop, avoid masking verified short glyphs, allow focused-only observed signs, and suppress OCR tails from a physical header strip when there is no lower body geometry. Keep explicitly occluded rows out of the visible transcript. Bounded recovery still uses the existing 60-region cap.
- d: tinted mention chip takes precedence over an incidental connector; restore visible chip even from a graphic guess. Use independent name ROI if a complete isolated clock is observed, and allow its name observations despite OCR clock disagreement. Clock correction selects a complete observed alternative under bounded chronology; unresolved disagreements are not fabricated. No model/API/storage changes.

Validation: 64 focused Node tests pass (54 existing plus 10 regression tests). Private probe of five provided screenshots confirms four offsets; private replay using annotated coordinates and synthetic text confirms four joins. This is not end-to-end OCR, actual Safari accuracy, or a guarantee that all rows are recovered. Unknown visible fragments can still require review. No screenshots, actual chat, or pixel signatures are published.
