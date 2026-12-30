import { vi } from "vitest";
import type { Mock } from "vitest";
vi.mock("axios", () => ({
  __esModule: true,
  default: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
  isAxiosError: vi.fn((err: unknown) => {
    return (
      typeof err === "object" &&
      err !== null &&
      "isAxiosError" in err &&
      (err as { isAxiosError: boolean }).isAxiosError === true
    );
  }),
}));
import { Test, TestingModule } from "@nestjs/testing";
import { from } from "rxjs";
import { HttpCircuitBreakerService } from "../../common/http/http-circuit-breaker.service.ts";
import { getRepositoryToken } from "@nestjs/typeorm";
import {
  BadGatewayException,
  GatewayTimeoutException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import axios from "axios";
import {
  DocumentationService,
  sanitizeHtml,
  sanitizeInput,
} from "./documentation.service.ts";
import { Documentation } from "./entities/documentation.entity.ts";
import { CreateDocumentationDto } from "./dto/create-documentation.dto.ts";

describe("DocumentationService", () => {
  let service: DocumentationService;

  const mockDoc: Documentation = {
    id: "uuid",
    title: "Doc",
    sourceUrl: "http://example.com/doc.md",
    componentId: "comp-uuid",
    author: "author",
    version: "1.0.0",
    parentId: null,
    order: 0,
    organizationId: "",
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const mockRepository = {
    create: vi.fn().mockImplementation((dto: Record<string, unknown>) => dto),
    save: vi
      .fn()
      .mockImplementation((doc: Documentation) =>
        Promise.resolve({ ...doc, id: doc.id ?? "uuid" }),
      ),
    find: vi.fn().mockResolvedValue([mockDoc]),
    findAndCount: vi.fn().mockResolvedValue([[mockDoc], 1]),
    findOne: vi.fn().mockResolvedValue(mockDoc),
    findOneBy: vi.fn().mockResolvedValue(mockDoc),
    merge: vi
      .fn()
      .mockImplementation(
        (entity: Documentation, dto: Record<string, unknown>) => ({
          ...entity,
          ...dto,
        }),
      ),
    remove: vi.fn().mockResolvedValue(mockDoc),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DocumentationService,
        {
          provide: HttpCircuitBreakerService,
          useValue: {
            get: vi.fn((_integration: string, url: string, config?: unknown) =>
              from(axios.get(url, config)),
            ),
          },
        },
        {
          provide: getRepositoryToken(Documentation),
          useValue: mockRepository,
        },
      ],
    }).compile();

    service = module.get<DocumentationService>(DocumentationService);
    vi.clearAllMocks();
  });

  it("should be defined", () => {
    expect(service).toBeDefined();
  });

  describe("create", () => {
    it("should create documentation", async () => {
      const dto: CreateDocumentationDto = {
        title: "New Doc",
        sourceUrl: "http://example.com/new.md",
        componentId: "id",
        author: "author",
        version: "1.0.0",
      };
      const result = await service.create(dto);
      expect(result.title).toBe(dto.title);
    });

    it("should assign organizationId when provided", async () => {
      const dto: CreateDocumentationDto = {
        title: "Org Doc",
        sourceUrl: "http://example.com/doc.md",
        componentId: "id",
        author: "author",
        version: "1.0.0",
      };
      const repoCreate = mockRepository.create;
      await service.create(dto, "org-uuid-1");
      expect(repoCreate).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: "org-uuid-1" }),
      );
    });
  });

  describe("findAll", () => {
    it("should return all documentation entries", async () => {
      mockRepository.findAndCount.mockResolvedValue([[mockDoc], 1]);
      const [data, total] = await service.findAll();
      expect(data).toEqual([mockDoc]);
      expect(total).toBe(1);
      expect(mockRepository.findAndCount).toHaveBeenCalledWith({
        where: {},
        skip: 0,
        take: 20,
      });
    });

    it("should filter by componentId when provided", async () => {
      mockRepository.findAndCount.mockResolvedValue([[mockDoc], 1]);
      const [data, total] = await service.findAll(0, 20, "comp-uuid");
      expect(data).toEqual([mockDoc]);
      expect(total).toBe(1);
      expect(mockRepository.findAndCount).toHaveBeenCalledWith({
        where: { componentId: "comp-uuid" },
        skip: 0,
        take: 20,
      });
    });

    it("should filter by organizationId when provided", async () => {
      const orgDoc = { ...mockDoc, organizationId: "org-uuid-1" };
      mockRepository.findAndCount.mockResolvedValue([[orgDoc], 1]);

      const [data, total] = await service.findAll(
        0,
        20,
        undefined,
        "org-uuid-1",
      );

      expect(data).toEqual([orgDoc]);
      expect(total).toBe(1);
      expect(mockRepository.findAndCount).toHaveBeenCalledWith({
        where: { organizationId: "org-uuid-1" },
        skip: 0,
        take: 20,
      });
    });

    it("should filter by both componentId and organizationId when both are provided", async () => {
      const orgDoc = { ...mockDoc, organizationId: "org-uuid-1" };
      mockRepository.findAndCount.mockResolvedValue([[orgDoc], 1]);

      const [data, total] = await service.findAll(
        0,
        20,
        "comp-uuid",
        "org-uuid-1",
      );

      expect(data).toEqual([orgDoc]);
      expect(total).toBe(1);
      expect(mockRepository.findAndCount).toHaveBeenCalledWith({
        where: { componentId: "comp-uuid", organizationId: "org-uuid-1" },
        skip: 0,
        take: 20,
      });
    });

    it("should return all entries without organization filter when organizationId is not provided", async () => {
      mockRepository.findAndCount.mockResolvedValue([[mockDoc], 1]);

      const [data] = await service.findAll(0, 20);

      expect(data).toEqual([mockDoc]);
      expect(mockRepository.findAndCount).toHaveBeenCalledWith(
        expect.objectContaining({ where: {} }),
      );
    });
  });

  describe("getContent", () => {
    it("should fetch and return content from sourceUrl", async () => {
      const markdownContent = "# Hello World";
      (axios.get as Mock).mockResolvedValue({ data: markdownContent });

      const result = await service.getContent("uuid");

      expect(axios.get).toHaveBeenCalledWith(
        mockDoc.sourceUrl,
        expect.objectContaining({ timeout: 10000 }),
      );
      expect(result).toBe(markdownContent);
    });

    it("should throw InternalServerErrorException for non-Axios errors", async () => {
      (axios.get as Mock).mockRejectedValue(new Error("Network error"));
      await expect(service.getContent("uuid")).rejects.toThrow(
        "Failed to fetch documentation content",
      );
    });

    it("should throw ServiceUnavailableException when Axios has no response (network failure)", async () => {
      const axiosNetworkError = Object.assign(
        new Error("connect ECONNREFUSED"),
        {
          isAxiosError: true,
          response: undefined,
          code: "ECONNREFUSED",
        },
      );
      (axios.get as Mock).mockRejectedValue(axiosNetworkError);
      await expect(service.getContent("uuid")).rejects.toThrow(
        ServiceUnavailableException,
      );
    });

    it("should throw NotFoundException when upstream returns 404", async () => {
      const axiosNotFound = Object.assign(new Error("Request failed"), {
        isAxiosError: true,
        response: { status: 404 },
      });
      (axios.get as Mock).mockRejectedValue(axiosNotFound);
      await expect(service.getContent("uuid")).rejects.toThrow(
        NotFoundException,
      );
    });

    it("should rethrow ServiceUnavailableException from the HTTP wrapper", async () => {
      (axios.get as Mock).mockRejectedValue(
        new ServiceUnavailableException({
          errorCode: "INTEGRATION_UNAVAILABLE",
        }),
      );
      await expect(service.getContent("uuid")).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
    });

    it("should rethrow GatewayTimeoutException (504) from the HTTP wrapper", async () => {
      (axios.get as Mock).mockRejectedValue(
        new GatewayTimeoutException({ errorCode: "INTEGRATION_TIMEOUT" }),
      );
      await expect(service.getContent("uuid")).rejects.toBeInstanceOf(
        GatewayTimeoutException,
      );
    });

    it("should throw BadGatewayException when upstream returns 5xx", async () => {
      const axiosUpstreamError = Object.assign(new Error("Request failed"), {
        isAxiosError: true,
        response: { status: 503 },
      });
      (axios.get as Mock).mockRejectedValue(axiosUpstreamError);
      await expect(service.getContent("uuid")).rejects.toThrow(
        BadGatewayException,
      );
    });
  });

  describe("renderContent", () => {
    it("should render markdown to sanitized HTML", async () => {
      (axios.get as Mock).mockResolvedValue({ data: "# Hello" });

      const result = await service.renderContent("uuid");

      expect(result).toContain("<h1>");
      expect(result).toContain("Hello");
    });

    it("should strip script tags from rendered output", async () => {
      (axios.get as Mock).mockResolvedValue({
        data: "Hello <script>alert('xss')</script>",
      });

      const result = await service.renderContent("uuid");

      expect(result).not.toContain("<script>");
    });
  });

  describe("buildTree", () => {
    it("should build a navigation tree from flat docs", async () => {
      const parent: Documentation = {
        ...mockDoc,
        id: "parent-id",
        title: "Parent",
        parentId: null,
        order: 0,
      };
      const child: Documentation = {
        ...mockDoc,
        id: "child-id",
        title: "Child",
        parentId: "parent-id",
        order: 1,
      };
      mockRepository.find.mockResolvedValue([parent, child]);

      const tree = await service.buildTree("comp-uuid");

      expect(tree).toHaveLength(1);
      expect(tree[0].id).toBe("parent-id");
      expect(tree[0].children).toHaveLength(1);
      expect(tree[0].children[0].id).toBe("child-id");
    });

    it("should return empty array when no docs exist", async () => {
      mockRepository.find.mockResolvedValue([]);

      const tree = await service.buildTree("comp-uuid");

      expect(tree).toHaveLength(0);
    });
  });

  describe("search", () => {
    it("should find docs matching the query by title", async () => {
      mockRepository.find.mockResolvedValue([
        { ...mockDoc, id: "1", title: "API Guide" },
        { ...mockDoc, id: "2", title: "Setup Instructions" },
      ]);

      const results = await service.search("api");

      expect(results).toHaveLength(1);
      expect(results[0].title).toBe("API Guide");
    });

    it("should give higher score to exact matches", async () => {
      mockRepository.find.mockResolvedValue([
        { ...mockDoc, id: "1", title: "api" },
        { ...mockDoc, id: "2", title: "API Reference Guide" },
      ]);

      const results = await service.search("api");

      expect(results).toHaveLength(2);
      expect(results[0].score).toBe(1.0);
      expect(results[1].score).toBe(0.5);
    });

    it("should return empty array when nothing matches", async () => {
      mockRepository.find.mockResolvedValue([
        { ...mockDoc, id: "1", title: "Setup" },
      ]);

      const results = await service.search("nonexistent");

      expect(results).toHaveLength(0);
    });

    it("should scope the search to a specific component when componentId is provided", async () => {
      mockRepository.find.mockResolvedValue([
        { ...mockDoc, id: "1", title: "API Guide" },
      ]);

      await service.search("api", "comp-uuid");

      expect(mockRepository.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: { componentId: "comp-uuid" } }),
      );
    });
  });

  describe("findByComponent", () => {
    it("should return documentation entries for a given componentId", async () => {
      mockRepository.find.mockResolvedValue([mockDoc]);

      const result = await service.findByComponent("comp-uuid");

      expect(result).toEqual([mockDoc]);
      expect(mockRepository.find).toHaveBeenCalledWith({
        where: { componentId: "comp-uuid" },
      });
    });
  });

  describe("update", () => {
    it("should merge and save the updated documentation", async () => {
      const updated = { ...mockDoc, title: "Updated Title" };
      mockRepository.findOne.mockResolvedValue(mockDoc);
      mockRepository.merge.mockReturnValue(updated);
      mockRepository.save.mockResolvedValue(updated);

      const result = await service.update("uuid", { title: "Updated Title" });

      expect(mockRepository.merge).toHaveBeenCalledWith(mockDoc, {
        title: "Updated Title",
      });
      expect(mockRepository.save).toHaveBeenCalledWith(updated);
      expect(result.title).toBe("Updated Title");
    });
  });

  describe("remove", () => {
    it("should find and remove the documentation entry", async () => {
      mockRepository.findOne.mockResolvedValue(mockDoc);
      mockRepository.remove.mockResolvedValue(undefined);

      await service.remove("uuid");

      expect(mockRepository.findOne).toHaveBeenCalledWith({
        where: { id: "uuid" },
      });
      expect(mockRepository.remove).toHaveBeenCalledWith(mockDoc);
    });
  });

  describe("findOne — NotFoundException", () => {
    it("should throw NotFoundException when documentation is not found", async () => {
      mockRepository.findOne.mockResolvedValue(null);

      await expect(service.findOne("non-existent-id")).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});

describe("sanitizeHtml", () => {
  it("should remove script tags", () => {
    const html = '<p>Hello</p><script>alert("xss")</script>';
    expect(sanitizeHtml(html)).not.toContain("<script>");
  });

  it("should remove iframe tags", () => {
    const html = '<iframe src="http://evil.com"></iframe>';
    expect(sanitizeHtml(html)).not.toContain("<iframe>");
  });

  it("should remove event handlers", () => {
    const html = '<img src="x" onerror="alert(1)">';
    expect(sanitizeHtml(html)).not.toContain("onerror");
  });

  it("should neutralize javascript: hrefs", () => {
    const html = '<a href="javascript:alert(1)">click</a>';
    const result = sanitizeHtml(html);
    expect(result).not.toContain("javascript:");
  });

  it("should preserve safe HTML", () => {
    const html = "<h1>Hello</h1><p>World</p>";
    expect(sanitizeHtml(html)).toBe(html);
  });

  it("should remove nested block tags that become dangerous after a first pass", () => {
    // Removing the inner <script>...</script> leaves an outer <script>...</script>
    // which requires a second iteration to remove.
    const html = "<sc<script>ript>alert(1)</sc</script>ript>";
    const result = sanitizeHtml(html);
    expect(result).not.toContain("<script");
    expect(result).not.toContain("alert(1)");
  });

  it("should remove self-closing tags that become dangerous after a first pass", () => {
    // Removing the inner <script> (self-closing) leaves an outer <script>
    // which requires a second iteration to remove.
    const html = "<sc<script>ript>";
    const result = sanitizeHtml(html);
    expect(result).not.toContain("<script");
  });

  it("should remove nested iframe tags across multiple iterations", () => {
    const html =
      "<ifr<iframe src='evil.com'>ame src='evil.com'></ifr</iframe>ame>";
    const result = sanitizeHtml(html);
    expect(result).not.toContain("<iframe");
  });

  it("should terminate and return a sanitized result even with deeply repeated nesting", () => {
    // Build input that requires several passes but stays within the iteration limit.
    let html = "attack";
    for (let i = 0; i < 5; i++) {
      html = `<sc<script>ript>${html}</sc</script>ript>`;
    }
    const result = sanitizeHtml(html);
    expect(result).not.toContain("<script");
    expect(typeof result).toBe("string");
  });
});

describe("sanitizeInput", () => {
  it("should allow safe alphanumeric characters", () => {
    expect(sanitizeInput("Hello World 123")).toBe("Hello World 123");
  });

  it("should allow safe punctuation", () => {
    const safe = "test-_,.:;!?@#%&()/";
    expect(sanitizeInput(safe)).toBe(safe);
  });

  it("should strip <script> tags", () => {
    expect(sanitizeInput("<script>alert(1)</script>")).not.toContain("<");
  });

  it("should strip angle brackets", () => {
    expect(sanitizeInput("foo <> bar")).toBe("foo  bar");
  });

  it("should strip backticks", () => {
    expect(sanitizeInput("`code`")).toBe("code");
  });

  it("should strip dollar signs", () => {
    expect(sanitizeInput("$100")).toBe("100");
  });

  it("should strip curly braces", () => {
    expect(sanitizeInput("{key: value}")).toBe("key: value");
  });

  it("should strip pipes", () => {
    expect(sanitizeInput("a | b")).toBe("a  b");
  });

  it("should return empty string for entirely dangerous input", () => {
    expect(sanitizeInput("<>{}`$|")).toBe("");
  });

  it("should preserve newlines and spaces", () => {
    expect(sanitizeInput("line1\nline2  spaced")).toBe("line1\nline2  spaced");
  });
});
