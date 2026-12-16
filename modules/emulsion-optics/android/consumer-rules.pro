# ML Kit wires its pieces together at runtime through component registrars.
# Shrinking removes or renames them and the segmenter starts half-built.
-keep class com.google.mlkit.** { *; }
-keep class com.google.android.gms.internal.mlkit_vision_subject_segmentation.** { *; }
-keep class com.google.firebase.components.** { *; }
-keep class com.nakitamray.emulsion.optics.** { *; }
