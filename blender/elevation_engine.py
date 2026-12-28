"""C2-continuous real-world elevation interpolation, smoothing, and continuity metrics."""
import math


def _circular_gaussian_smooth(vals: list[float], sigma: float = 2.2, closed: bool = True) -> list[float]:
    n = len(vals)
    if n < 3 or sigma <= 0:
        return list(vals)
    radius = max(1, int(math.ceil(sigma * 3.0)))
    kernel = [math.exp(-0.5 * (k / sigma) ** 2) for k in range(-radius, radius + 1)]
    k_sum = sum(kernel)
    out = []
    for i in range(n):
        acc = 0.0
        w_sum = 0.0
        for d, w in zip(range(-radius, radius + 1), kernel):
            j = i + d
            if closed:
                j %= n
            elif j < 0 or j >= n:
                continue
            acc += vals[j] * w
            w_sum += w
        out.append(acc / (w_sum or k_sum))
    return out


def _eval_periodic_catmull(kf: list[tuple[float, float]], p: float) -> float:
    """Evaluate C1/C2-smoothed periodic keyframe profile [[progress, z_m], ...] at p in [0, 1)."""
    p = p % 1.0
    m = len(kf)
    if m == 0:
        return 0.0
    if m == 1:
        return kf[0][1]

    # Locate segment enclosing p (wrapped periodically)
    seg = m - 1
    for i in range(m - 1):
        if kf[i][0] <= p <= kf[i + 1][0]:
            seg = i
            break
    p0, z0 = kf[(seg - 1) % m]
    p1, z1 = kf[seg]
    p2, z2 = kf[(seg + 1) % m]
    p3, z3 = kf[(seg + 2) % m]

    # Unwrap periodic progress span
    if p2 < p1:
        p2 += 1.0
    if p < p1:
        p += 1.0
    if p0 > p1:
        p0 -= 1.0
    if p3 < p2:
        p3 += 1.0

    span = max(p2 - p1, 1e-6)
    t = max(0.0, min(1.0, (p - p1) / span))
    # Blend cubic Catmull-Rom with cosine ease for zero sharp vertical kinks
    t2 = t * t
    t3 = t2 * t
    cm = 0.5 * (
        (2.0 * z1)
        + (-z0 + z2) * t
        + (2.0 * z0 - 5.0 * z1 + 4.0 * z2 - z3) * t2
        + (-z0 + 3.0 * z1 - 3.0 * z2 + z3) * t3
    )
    cos_z = z1 + (z2 - z1) * (0.5 - 0.5 * math.cos(t * math.pi))
    return 0.65 * cm + 0.35 * cos_z


def apply_c2_elevation(
    samples_xyz: list[list[float]],
    profile_keyframes: list[list[float]] | None,
    closed: bool = True,
    smooth_sigma: float = 2.6,
) -> list[list[float]]:
    """Apply real-world C2-continuous altitude curve z(s) in meters to [x, y, z] samples."""
    n = len(samples_xyz)
    if n == 0 or not profile_keyframes:
        return samples_xyz

    # Normalize & deduplicate keyframes sorted by progress in [0, 1)
    kf = sorted(
        [(float(k[0]) % 1.0, float(k[1])) for k in profile_keyframes if float(k[0]) < 1.0 or len(profile_keyframes) == 1],
        key=lambda item: item[0],
    )
    if not kf:
        return samples_xyz

    # Compute cumulative horizontal arc-length progress
    dists = [0.0]
    segs = n if closed else n - 1
    for i in range(segs):
        a = samples_xyz[i]
        b = samples_xyz[(i + 1) % n]
        dists.append(dists[-1] + math.hypot(float(b[0]) - float(a[0]), float(b[1]) - float(a[1])))
    total_len = dists[-1] or 1.0

    zs = [_eval_periodic_catmull(kf, dists[i] / total_len) for i in range(n)]
    # Pin start/finish datum smoothly and apply two circular Gaussian passes for C2 smoothness
    zs = _circular_gaussian_smooth(zs, sigma=smooth_sigma, closed=closed)
    zs = _circular_gaussian_smooth(zs, sigma=max(1.2, smooth_sigma * 0.65), closed=closed)
    z0 = zs[0]
    return [[float(samples_xyz[i][0]), float(samples_xyz[i][1]), zs[i] - z0] for i in range(n)]


def analyze_elevation(samples: list, closed: bool) -> dict:
    n = len(samples)
    segs = n if closed else n - 1
    zs = [float(s[2]) for s in samples]
    max_step = 0.0
    max_grade = 0.0
    arc_len = 0.0
    grades = []
    for i in range(segs):
        a = samples[i]
        b = samples[(i + 1) % n]
        dx = float(b[0]) - float(a[0])
        dy = float(b[1]) - float(a[1])
        dz = float(b[2]) - float(a[2])
        hd = math.hypot(dx, dy) or 1e-6
        arc_len += math.sqrt(dx * dx + dy * dy + dz * dz)
        max_step = max(max_step, abs(dz))
        g = dz / hd
        grades.append(g)
        max_grade = max(max_grade, abs(g) * 100.0)

    max_slope_change_deg = 0.0
    for i in range(len(grades)):
        if not closed and i == len(grades) - 1:
            break
        a1 = math.degrees(math.atan(grades[i]))
        a2 = math.degrees(math.atan(grades[(i + 1) % len(grades)]))
        max_slope_change_deg = max(max_slope_change_deg, abs(a2 - a1))

    return {
        "arcLengthM": arc_len,
        "minZ": min(zs),
        "maxZ": max(zs),
        "deltaM": max(zs) - min(zs),
        "maxSampleStepM": max_step,
        "maxGradePct": max_grade,
        "maxSlopeChangeDeg": max_slope_change_deg,
    }
