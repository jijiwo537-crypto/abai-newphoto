#include <metal_stdlib>
#include <SwiftUI/SwiftUI.h>
using namespace metal;

[[ stitchable ]] half4 cleanupRipple(float2 position, SwiftUI::Layer layer,
                                     float4 bounds, float2 origin, float age, float travel) {
    float2 size = bounds.zw;
    float2 p = position - bounds.xy;
    float2 v = p - origin;
    float2 aspect = float2(1.04, 0.92);
    float2 scaled = v * aspect;
    float r = length(scaled);
    float2 radial = v / max(length(v), 1.0);
    float2 extent = max(origin, size - origin) * aspect;
    float farCorner = length(extent);
    float theta = atan2(scaled.y, scaled.x);
    // One outward pressure front with a small asymmetry, not translating the content as a unit.
    float front = (farCorner + 42.0) * travel;
    float directionBias = (sin(theta * 3.0 + 0.7) * 0.044 + sin(theta * 5.0 - 0.4) * 0.019) * front;
    float delta = r - front - directionBias;
    float width = 29.0 + 11.0 * travel;
    float u = delta / width;
    float strength = smoothstep(0.0, 0.07, age) * (1.0 - smoothstep(0.59, 0.76, age));
    // Pull pixels into the moving crest and push them out of its wake. Long low-energy tail.
    float crest = exp(-u * u);
    float wakePhase = (u + 1.04) * 1.18;
    float wake = exp(-wakePhase * wakePhase);
    float bend = strength * (48.0 * crest - 27.0 * wake) * smoothstep(0.0, 20.0, r);
    float2 offset = radial * bend;
    float2 safeMin = bounds.xy + 0.5;
    float2 safeMax = bounds.xy + size - 0.5;
    half4 value = layer.sample(clamp(position + offset, safeMin, safeMax));
    // Subtle dispersion on the moving front only; no whole-screen tint.
    float split = 2.5 * crest * strength;
    value.r = layer.sample(clamp(position + offset + radial * split, safeMin, safeMax)).r;
    value.b = layer.sample(clamp(position + offset - radial * split, safeMin, safeMax)).b;
    float2 edges = min(p, size - p);
    float edge = max(0.0, min(edges.x, edges.y));
    // Light reacts locally where the front actually meets the boundary.
    float arrivalPhase = (delta + 4.0) / 25.0;
    float arrival = exp(-arrivalPhase * arrivalPhase) * exp(-edge / 23.0) * strength;
    float glow = min(0.70, 0.64 * arrival + 0.025 * crest * strength);
    half3 pearl = half3(0.65, 0.79, 1.0);
    value.rgb = 1.0h - (1.0h - value.rgb) * (1.0h - pearl * half(glow));
    return value;
}
