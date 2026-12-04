using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Text.Json.Nodes;
using Autodesk.Revit.DB;

namespace ContoursToRevit
{
    /// <summary>
    /// "Update in place": the site can be moved / rotated in Revit after it is placed, and later sends follow it.
    ///
    /// The web app still computes every coordinate at the Project Base Point. The job carries an "adjust" — a rigid
    /// move (rotation about a vertical axis through the Project Base Point, then a translation) — that this side applies
    /// to everything it creates. After each send every tagged element remembers its pose (in its Meta JSON); reading the
    /// model compares the pose now with the stored one, so the web app can tell how far the site was moved in Revit.
    /// </summary>
    internal static class Adjust
    {
        public static double Angle;               // radians, counter-clockwise
        public static XYZ Move = XYZ.Zero;
        public static XYZ Pivot = XYZ.Zero;

        public static bool IsSet => Math.Abs(Angle) > 1e-9 || Move.GetLength() > 1e-6;

        public static void Load(Document doc, JsonElement job)
        {
            Pivot = BasePoint.GetProjectBasePoint(doc).Position;
            Angle = 0; Move = XYZ.Zero;
            if (!job.Has("adjust")) return;
            var a = job.Obj("adjust");
            Angle = a.Num("a", 0) * Math.PI / 180;
            Move = new XYZ(a.Num("dx", 0), a.Num("dy", 0), a.Num("dz", 0));
        }

        /// <summary>Where a point at the nominal (Project Base Point) position ends up.</summary>
        public static XYZ Point(XYZ p)
        {
            double c = Math.Cos(Angle), s = Math.Sin(Angle), x = p.X - Pivot.X, y = p.Y - Pivot.Y;
            return new XYZ(Pivot.X + c * x - s * y + Move.X, Pivot.Y + s * x + c * y + Move.Y, p.Z + Move.Z);
        }

        /// <summary>Move freshly created elements (at their nominal position) to the adjusted one. Inside a transaction.</summary>
        public static void Apply(Document doc, ICollection<ElementId> ids)
        {
            if (!IsSet || ids == null || ids.Count == 0) return;
            if (Math.Abs(Angle) > 1e-9)
                ElementTransformUtils.RotateElements(doc, ids, Line.CreateBound(new XYZ(Pivot.X, Pivot.Y, 0), new XYZ(Pivot.X, Pivot.Y, 1)), Angle);
            if (Move.GetLength() > 1e-6) ElementTransformUtils.MoveElements(doc, ids, Move);
        }

        // ---------------------------------------------------------------- poses

        private static readonly string[] PosedRoles = { "existing", "proposed", "aerial", "dxf-existing", "dxf-proposed" };

        /// <summary>Record the current pose of every tagged site element (after a send, so later moves can be measured).</summary>
        public static void RecordPoses(Document doc, List<string> warnings)
        {
            var list = Storage.FindTagged(doc).Where(t => PosedRoles.Contains(t.Role)).ToList();
            if (list.Count == 0) return;
            using var t = Importer.Begin(doc, "Contours to Revit - remember positions", warnings);
            foreach (var tg in list)
            {
                try
                {
                    var pose = PoseOf(tg.Element);
                    if (pose != null) Storage.Tag(tg.Element, tg.Role, WithPose(tg.Meta, pose));
                }
                catch (Exception ex) { warnings.Add("Couldn't record where " + tg.Role + " is: " + ex.Message); }
            }
            Importer.Commit(t, warnings);
        }

        private static string WithPose(string meta, JsonObject pose)
        {
            JsonObject o;
            try { o = JsonNode.Parse(string.IsNullOrWhiteSpace(meta) ? "{}" : meta) as JsonObject ?? new JsonObject(); }
            catch { o = new JsonObject(); }
            o["pose"] = pose;
            return o.ToJsonString();
        }

        private static double R4(double v) => Math.Round(v, 4);

        public static JsonObject PoseOf(Element e)
        {
            switch (e)
            {
                case ImportInstance ii:
                    {
                        var tr = ii.GetTotalTransform();
                        return new JsonObject { ["k"] = "link", ["x"] = R4(tr.Origin.X), ["y"] = R4(tr.Origin.Y), ["z"] = R4(tr.Origin.Z), ["a"] = Math.Atan2(tr.BasisX.Y, tr.BasisX.X) };
                    }
                case ImageInstance im:
                    {
                        var c = im.GetLocation(BoxPlacement.Center);
                        return new JsonObject { ["k"] = "image", ["x"] = R4(c.X), ["y"] = R4(c.Y), ["z"] = R4(c.Z), ["a"] = Angle };
                    }
                case Toposolid ts:
                    {
                        var o = Outline(ts);
                        var bb = ts.get_BoundingBox(null);
                        if (o == null || bb == null) return null;
                        var (pts, cx, cy) = o.Value;
                        // A sample of the outline corners, always including the one farthest from the centroid.
                        var far = pts.OrderByDescending(p => (p.X - cx) * (p.X - cx) + (p.Y - cy) * (p.Y - cy)).First();
                        var step = Math.Max(1, pts.Count / 48);
                        var sample = pts.Where((p, i) => i % step == 0).ToList();
                        if (!sample.Contains(far)) sample.Insert(0, far);
                        var v = new JsonArray();
                        foreach (var p in sample) { v.Add(R4(p.X)); v.Add(R4(p.Y)); }
                        return new JsonObject { ["k"] = "topo", ["x"] = R4(cx), ["y"] = R4(cy), ["z"] = R4(bb.Max.Z), ["v"] = v };
                    }
            }
            return null;
        }

        /// <summary>The outer outline of a Toposolid's flat bottom face: corners and area centroid.</summary>
        private static (List<XYZ> pts, double cx, double cy)? Outline(Toposolid ts)
        {
            var geo = ts.get_Geometry(new Options { DetailLevel = ViewDetailLevel.Coarse });
            PlanarFace best = null;
            foreach (var s in Solids(geo))
                foreach (Face f in s.Faces)
                    if (f is PlanarFace pf && pf.FaceNormal.Z < -0.99 && (best == null || pf.Area > best.Area)) best = pf;
            if (best == null) return null;
            List<XYZ> outer = null; double outerArea = 0, ocx = 0, ocy = 0;
            foreach (var loop in best.GetEdgesAsCurveLoops())
            {
                var pts = loop.Select(c => c.GetEndPoint(0)).ToList();
                if (pts.Count < 3) continue;
                double a = 0, cx = 0, cy = 0;
                for (int i = 0; i < pts.Count; i++)
                {
                    var p = pts[i]; var q = pts[(i + 1) % pts.Count];
                    var cr = p.X * q.Y - q.X * p.Y;
                    a += cr; cx += (p.X + q.X) * cr; cy += (p.Y + q.Y) * cr;
                }
                if (Math.Abs(a) < 1e-9) continue;
                if (Math.Abs(a) > outerArea) { outerArea = Math.Abs(a); outer = pts; ocx = cx / (3 * a); ocy = cy / (3 * a); }
            }
            return outer == null ? null : (outer, ocx, ocy);
        }

        private static IEnumerable<Solid> Solids(GeometryElement ge)
        {
            if (ge == null) yield break;
            foreach (var o in ge)
            {
                if (o is Solid s && s.Faces.Size > 0) yield return s;
                else if (o is GeometryInstance gi) foreach (var x in Solids(gi.GetInstanceGeometry())) yield return x;
            }
        }

        /// <summary>
        /// How the element moved since its pose was recorded, as {a (deg), dx, dy, dz} about the Project Base Point,
        /// or null when it can't be told. Links placed before poses were recorded count as placed at the base point.
        /// </summary>
        public static Dictionary<string, object> Drift(Element e, string meta, XYZ pivot)
        {
            try
            {
                JsonElement pose = default;
                var has = false;
                if (!string.IsNullOrWhiteSpace(meta))
                {
                    using var d = JsonDocument.Parse(meta);
                    if (d.RootElement.ValueKind == JsonValueKind.Object && d.RootElement.TryGetProperty("pose", out var p)) { pose = p.Clone(); has = true; }
                }
                var now = PoseOf(e);
                if (now == null) return null;
                double x0, y0, z0, a0 = 0;
                if (has) { x0 = pose.Num("x", 0); y0 = pose.Num("y", 0); z0 = pose.Num("z", 0); a0 = pose.Num("a", 0); }
                else if (e is ImportInstance) { x0 = pivot.X; y0 = pivot.Y; z0 = pivot.Z; }
                else return null;

                double x1 = (double)now["x"], y1 = (double)now["y"], z1 = (double)now["z"], th;
                if (e is ImportInstance) th = (double)now["a"] - a0;
                else if (e is ImageInstance) th = 0;               // images: position only
                else
                {
                    var r = TopoRotation(pose, e as Toposolid, x0, y0, x1, y1);
                    if (r == null) return null;
                    th = r.Value;
                }
                th = Math.Atan2(Math.Sin(th), Math.Cos(th));
                // p' = R(p - c0) + c1  ⇔  R(p - P) + P + d  with  d = c1 - P - R(c0 - P)
                double c = Math.Cos(th), s = Math.Sin(th), ux = x0 - pivot.X, uy = y0 - pivot.Y;
                var dx = x1 - pivot.X - (c * ux - s * uy);
                var dy = y1 - pivot.Y - (s * ux + c * uy);
                return new Dictionary<string, object> { ["a"] = Math.Round(th * 180 / Math.PI, 5), ["dx"] = R4(dx), ["dy"] = R4(dy), ["dz"] = R4(z1 - z0), ["k"] = has ? "pose" : "assumed" };
            }
            catch { return null; }
        }

        /// <summary>Rotation that maps the stored outline sample onto the current outline (smallest angle that fits).</summary>
        private static double? TopoRotation(JsonElement pose, Toposolid ts, double cx0, double cy0, double cx1, double cy1)
        {
            if (ts == null || !pose.TryGetProperty("v", out var va) || va.ValueKind != JsonValueKind.Array) return null;
            var f = va.EnumerateArray().Select(x => x.GetDouble()).ToArray();
            var S = new List<(double x, double y)>();
            for (int i = 0; i + 1 < f.Length; i += 2) S.Add((f[i] - cx0, f[i + 1] - cy0));
            var o = Outline(ts);
            if (S.Count < 3 || o == null) return null;
            var Q = o.Value.pts.Select(p => (x: p.X - cx1, y: p.Y - cy1)).ToList();
            var far = S.OrderByDescending(p => p.x * p.x + p.y * p.y).First();
            var r = Math.Sqrt(far.x * far.x + far.y * far.y);
            if (r < 0.5) return 0;
            double? best = null; var bestAbs = double.MaxValue;
            foreach (var q in Q)
            {
                if (Math.Abs(Math.Sqrt(q.x * q.x + q.y * q.y) - r) > 0.2) continue;
                var th = Math.Atan2(q.y, q.x) - Math.Atan2(far.y, far.x);
                th = Math.Atan2(Math.Sin(th), Math.Cos(th));
                double c = Math.Cos(th), s = Math.Sin(th), err = 0;
                foreach (var p in S)
                {
                    double X = c * p.x - s * p.y, Y = s * p.x + c * p.y, m = double.MaxValue;
                    foreach (var w in Q) m = Math.Min(m, (w.x - X) * (w.x - X) + (w.y - Y) * (w.y - Y));
                    err = Math.Max(err, m);
                    if (err > 0.04) break;            // 0.2 ft
                }
                if (err <= 0.04 && Math.Abs(th) < bestAbs) { bestAbs = Math.Abs(th); best = th; }
            }
            return best;
        }
    }
}
