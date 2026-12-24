import { describe, expect, it } from "vitest";

import { featuredProjects, getProject, projects } from "@/lib/projects";

describe("project registry", () => {
  it("publishes only the repository-backed Engineerious project", () => {
    expect(projects.map((project) => project.slug)).toEqual(["engineerious"]);
    expect(featuredProjects.map((project) => project.slug)).toEqual(["engineerious"]);
    expect(getProject("engineerious")).toMatchObject({
      title: "Engineerious",
      status: "In development",
      role: "Independent AI publication",
    });
    expect(getProject("unpublished-example")).toBeUndefined();
  });

  it("keeps project slugs unique and case studies substantial", () => {
    const slugs = projects.map((project) => project.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    for (const project of projects) {
      expect(project.architecture.length).toBeGreaterThanOrEqual(4);
      expect(project.decisions.length).toBeGreaterThanOrEqual(3);
      expect(project.technologies.length).toBeGreaterThanOrEqual(5);
    }
  });
});
