// Business links to a category by NAME:  Business.category (string) and Business.subcategory (string).
// If your Business schema stores category ids instead, change the count/cascade queries below.
const mongoose = require("mongoose");
const Category = require("../models/Category");
const Business = require("../models/Business");

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const slugify = (s) =>
  s.toLowerCase().trim().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const uniqueSlug = async (name, excludeId) => {
  const base = slugify(name) || "category";
  let slug = base;
  let n = 2;
  while (await Category.exists({ slug, ...(excludeId && { _id: { $ne: excludeId } }) })) {
    slug = `${base}-${n++}`;
  }
  return slug;
};

const sameNameExists = (name, parent, excludeId) =>
  Category.exists({
    name: new RegExp(`^${escapeRegex(name)}$`, "i"),
    parent: parent || null,
    ...(excludeId && { _id: { $ne: excludeId } }),
  });

const countBusinesses = async (cat, parentDoc) => {
  if (!cat.parent) return Business.countDocuments({ category: cat.name });
  return Business.countDocuments({ category: parentDoc?.name, subcategory: cat.name });
};

// GET /api/admin/categories  -> tree with business counts
exports.listCategories = async (req, res) => {
  try {
    const [all, catCounts, subCounts] = await Promise.all([
      Category.find().sort({ order: 1, name: 1 }).lean(),
      Business.aggregate([{ $group: { _id: "$category", n: { $sum: 1 } } }]),
      Business.aggregate([{ $group: { _id: { c: "$category", s: "$subcategory" }, n: { $sum: 1 } } }]),
    ]);

    const topCount = Object.fromEntries(catCounts.map((c) => [c._id, c.n]));
    const byId = Object.fromEntries(all.map((c) => [String(c._id), c]));

    const tops = all.filter((c) => !c.parent).map((c) => ({ ...c, businessCount: topCount[c.name] || 0, children: [] }));
    const topMap = Object.fromEntries(tops.map((t) => [String(t._id), t]));

    all.filter((c) => c.parent).forEach((s) => {
      const parent = topMap[String(s.parent)];
      if (!parent) return; // orphan, ignore
      const hit = subCounts.find((x) => x._id.c === parent.name && x._id.s === s.name);
      parent.children.push({ ...s, businessCount: hit ? hit.n : 0 });
    });

    res.json({ categories: tops, total: all.length });
  } catch (err) {
    console.error("listCategories:", err);
    res.status(500).json({ message: "Could not load categories" });
  }
};

// POST /api/admin/categories   body: { name, description?, parent? }
exports.createCategory = async (req, res) => {
  try {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    if (!name) return res.status(400).json({ message: "Category name is required" });

    let parent = null;
    if (req.body.parent) {
      if (!mongoose.isValidObjectId(req.body.parent)) return res.status(400).json({ message: "Invalid parent category" });
      parent = await Category.findById(req.body.parent);
      if (!parent) return res.status(404).json({ message: "Parent category not found" });
      if (parent.parent) return res.status(400).json({ message: "Subcategories cannot have their own subcategories" });
    }

    if (await sameNameExists(name, parent?._id))
      return res.status(409).json({ message: parent ? "This subcategory already exists here" : "This category already exists" });

    const cat = await Category.create({
      name,
      slug: await uniqueSlug(name),
      description: typeof req.body.description === "string" ? req.body.description.trim() : "",
      parent: parent?._id || null,
      isActive: req.body.isActive !== false,
    });
    res.status(201).json(cat);
  } catch (err) {
    console.error("createCategory:", err);
    res.status(500).json({ message: "Could not create category" });
  }
};

// PUT /api/admin/categories/:id   body: { name?, description?, isActive? }
exports.updateCategory = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid category id" });

    const cat = await Category.findById(id);
    if (!cat) return res.status(404).json({ message: "Category not found" });
    const parentDoc = cat.parent ? await Category.findById(cat.parent) : null;

    const oldName = cat.name;

    if (typeof req.body.name === "string") {
      const name = req.body.name.trim();
      if (!name) return res.status(400).json({ message: "Category name is required" });
      if (name !== oldName) {
        if (await sameNameExists(name, cat.parent, cat._id))
          return res.status(409).json({ message: "Another category with this name already exists here" });
        cat.name = name;
        cat.slug = await uniqueSlug(name, cat._id);
      }
    }
    if (typeof req.body.description === "string") cat.description = req.body.description.trim();
    if (typeof req.body.isActive === "boolean") cat.isActive = req.body.isActive;

    await cat.save();

    // keep businesses in sync after a rename
    if (cat.name !== oldName) {
      if (!cat.parent) await Business.updateMany({ category: oldName }, { category: cat.name });
      else await Business.updateMany({ category: parentDoc?.name, subcategory: oldName }, { subcategory: cat.name });
    }

    res.json(cat);
  } catch (err) {
    console.error("updateCategory:", err);
    res.status(500).json({ message: "Could not update category" });
  }
};

// DELETE /api/admin/categories/:id
exports.deleteCategory = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).json({ message: "Invalid category id" });

    const cat = await Category.findById(id);
    if (!cat) return res.status(404).json({ message: "Category not found" });

    if (!cat.parent) {
      const subs = await Category.countDocuments({ parent: cat._id });
      if (subs > 0)
        return res.status(400).json({ message: `Delete its ${subs} subcategor${subs === 1 ? "y" : "ies"} first` });
    }

    const parentDoc = cat.parent ? await Category.findById(cat.parent) : null;
    const used = await countBusinesses(cat, parentDoc);
    if (used > 0)
      return res.status(400).json({
        message: `${used} business${used === 1 ? " is" : "es are"} using this category. Move them first, or deactivate the category instead.`,
      });

    await cat.deleteOne();
    res.json({ message: "Category deleted" });
  } catch (err) {
    console.error("deleteCategory:", err);
    res.status(500).json({ message: "Could not delete category" });
  }
};
