# Phase 5C.4 completion

The frozen synthetic policy was evaluated against the previously sealed set. The evaluator abstention gate was corrected to the prewritten freeze before inspecting the first pass, then evaluation was repeated. Operational referral policy and thresholds were not changed. The set contains 248 records in 25 connected creator/trajectory groups. It shares a generator family and includes cloned examples. This is an evaluation milestone, not real-world validation.

The conservative referral had 18 TP, 9 FP, 53 FN and 76 TN among non-abstaining labeled cases. Conditional recall was 25.4%, overall recall including abstentions 25.0%, conditional FPR 10.6%, and labeled coverage 81.25%. Eight viral cases were not referred, but all eight displayed Potential bot risk. The behavioral finding rate among accepted legitimate cases was 61.5%. All eight missing-evidence cases displayed Insufficient data. Additional results, scenario tables and limitations are recorded in SEALED_DATASET_EVALUATION_RESULTS.md and phase5c4/results.json.

No trained ML or ensemble artifact and independently selected threshold were frozen before unsealing, so none was eligible. XGBoost, LightGBM and CatBoost remain unevaluated. The simplest supported operational component is the existing conservative claim-integrity referral with human review. Behavioral findings and statistical thresholds remain qualified research observations. The prior Phase 5C.3A unfavorable results are preserved.

The 145 existing tests and one new evaluation-output test passed, 146 total, with zero failures or skips in the reported runs. The separately enabled authenticated PostgreSQL campaigner/admin test passed as an additional run. Existing synthetic SQLite, reviewer, correction, audit, tenant and desktop/mobile staging checks passed. No real provider, payout logic or main application was connected.

Real-provider ingestion and production remain NO-GO, including the unresolved image vulnerabilities and rights, privacy, retention, identity and independent review gates. The Phase 5D dashboard contracts are prepared without redesign. Phase 5D awaits explicit approval.

The final verified source archive is fraud-detection-20261203-160643-5c4-final.zip in the sibling backups directory.
